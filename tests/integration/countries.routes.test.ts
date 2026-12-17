import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import {
  RestCountriesClient,
  type CountryProviderClient,
} from '../../src/clients/restCountries.client.js';
import { ExternalServiceError } from '../../src/errors/appError.js';
import { CacheService } from '../../src/services/cache.service.js';
import type { RawCountry } from '../../src/types/country.types.js';

const sampleRawCountries: readonly RawCountry[] = [
  {
    codes: { alpha_3: 'GTM' },
    names: { common: 'Guatemala' },
    capitals: [{ name: 'Guatemala City', attributes: { primary: true } }],
    currencies: [{ code: 'GTQ', name: 'Guatemalan quetzal', symbol: 'Q' }],
    languages: [{ name: 'Spanish' }],
    borders: ['HND', 'SLV'],
    population: 16858333,
    area: { kilometers: 108889 },
    region: 'Americas',
  },
  {
    codes: { alpha_3: 'SLV' },
    names: { common: 'El Salvador' },
    capitals: [{ name: 'San Salvador' }],
    currencies: [{ code: 'USD' }],
    languages: [{ name: 'Spanish' }],
    borders: ['GTM', 'HND'],
    population: 6486201,
    area: { kilometers: 21041 },
    region: 'Americas',
  },
  {
    codes: { alpha_3: 'HND' },
    names: { common: 'Honduras' },
    capitals: [{ name: 'Tegucigalpa', attributes: { primary: true } }],
    currencies: [{ code: 'HNL' }],
    languages: [{ name: 'Spanish' }],
    borders: ['GTM', 'SLV', 'NIC'],
    population: 9904608,
    area: { kilometers: 112492 },
    region: 'Americas',
  },
  {
    codes: { alpha_3: 'NIC' },
    names: { common: 'Nicaragua' },
    capitals: [{ name: 'Managua' }],
    currencies: [{ code: 'NIO' }],
    languages: [{ name: 'Spanish' }],
    borders: ['HND', 'CRI'],
    population: 6624554,
    area: { kilometers: 130373 },
    region: 'Americas',
  },
  {
    codes: { alpha_3: 'CRI' },
    names: { common: 'Costa Rica' },
    capitals: [{ name: 'San José', attributes: { primary: true } }],
    currencies: [{ code: 'CRC' }],
    languages: [{ name: 'Spanish' }],
    borders: ['NIC', 'PAN'],
    population: 5094114,
    area: { kilometers: 51100 },
    region: 'Americas',
  },
  {
    codes: { alpha_3: 'PAN' },
    names: { common: 'Panama' },
    capitals: [{ name: 'Panama City', attributes: { primary: true } }],
    currencies: [{ code: 'PAB' }, { code: 'USD' }],
    languages: [{ name: 'Spanish' }],
    borders: ['CRI'],
    population: 4314768,
    area: { kilometers: 75417 },
    region: 'Americas',
  },
  {
    codes: { alpha_3: 'JPN' },
    names: { common: 'Japan' },
    capitals: [{ name: 'Tokyo', attributes: { primary: true } }],
    currencies: [{ code: 'JPY' }],
    languages: [{ name: 'Japanese' }],
    borders: [],
    population: 125836021,
    area: { kilometers: 377930 },
    region: 'Asia',
  },
  {
    codes: { alpha_3: '' },
    names: { common: 'Abkhazia' },
    capitals: [{ name: 'Sukhumi' }],
    region: 'Asia',
  },
];

function buildTestApp(options?: {
  fetchAllCountries?: () => Promise<readonly RawCountry[]>;
  checkHealth?: () => Promise<boolean>;
  rateLimitLimit?: number;
}) {
  const fetchAllCountries = vi.fn(
    options?.fetchAllCountries ?? (async () => sampleRawCountries),
  );
  const checkHealth = vi.fn(options?.checkHealth ?? (async () => true));
  const client: CountryProviderClient = { fetchAllCountries, checkHealth };
  const cache = new CacheService<readonly RawCountry[]>({ ttlSeconds: 86_400 });
  const app = createApp({
    client,
    cache,
    rateLimit: { windowMs: 60_000, limit: options?.rateLimitLimit ?? 100 },
  });
  return { app, fetchAllCountries, checkHealth };
}

describe('countries-middleware-api root endpoints integration', () => {
  it('GET /health returns 200 HealthStatusDto when upstream is ok and hides x-powered-by', async () => {
    const { app, checkHealth } = buildTestApp();
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      timestamp: expect.any(String),
      upstream: 'ok',
    });
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(checkHealth).toHaveBeenCalledTimes(1);
  });

  it('GET /health returns 503 degraded when upstream checkHealth fails', async () => {
    const { app } = buildTestApp({ checkHealth: async () => false });
    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      status: 'degraded',
      timestamp: expect.any(String),
      upstream: 'unavailable',
    });
  });

  it('GET /countries/:code returns CountryDto and caches upstream calls across requests', async () => {
    const { app, fetchAllCountries } = buildTestApp();

    const first = await request(app).get('/countries/gtm');
    expect(first.status).toBe(200);
    expect(first.body).toEqual({
      code: 'GTM',
      name: 'Guatemala',
      region: 'Americas',
      capital: 'Guatemala City',
      population: 16858333,
      areaKm2: 108889,
      densityPerKm2: 154.82,
      currencies: ['GTQ'],
      languages: ['Spanish'],
      neighbors: [
        { code: 'SLV', name: 'El Salvador' },
        { code: 'HND', name: 'Honduras' },
      ],
    });

    const second = await request(app).get('/countries/PAN');
    expect(second.status).toBe(200);
    expect(second.body.code).toBe('PAN');
    expect(fetchAllCountries).toHaveBeenCalledTimes(1);
  });

  it('GET /countries/:code validates alpha-3 format, length, and path traversal (400) and returns 404 COUNTRY_NOT_FOUND', async () => {
    const { app } = buildTestApp();

    const shortCode = await request(app).get('/countries/12');
    expect(shortCode.status).toBe(400);
    expect(shortCode.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: expect.stringContaining('code'),
      },
    });

    const longCode = await request(app).get('/countries/ABCD');
    expect(longCode.status).toBe(400);
    expect(longCode.body.error.code).toBe('VALIDATION_ERROR');

    const traversalCode = await request(app).get('/countries/..%2F..%2Fetc');
    expect(traversalCode.status).toBe(400);
    expect(traversalCode.body.error.code).toBe('VALIDATION_ERROR');

    const missing = await request(app).get('/countries/ZZZ');
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({
      error: {
        code: 'COUNTRY_NOT_FOUND',
        message: "Country with code 'ZZZ' not found",
      },
    });
  });

  it('GET /routes computes shortest land route, handles unreachable (200), and validates query params (400)', async () => {
    const { app } = buildTestApp();

    const reachable = await request(app).get('/routes?from=gtm&to=pan');
    expect(reachable.status).toBe(200);
    expect(reachable.body).toEqual({
      from: 'GTM',
      to: 'PAN',
      reachable: true,
      crossings: 4,
      path: [
        { code: 'GTM', name: 'Guatemala' },
        { code: 'HND', name: 'Honduras' },
        { code: 'NIC', name: 'Nicaragua' },
        { code: 'CRI', name: 'Costa Rica' },
        { code: 'PAN', name: 'Panama' },
      ],
    });

    const unreachable = await request(app).get('/routes?from=GTM&to=JPN');
    expect(unreachable.status).toBe(200);
    expect(unreachable.body).toEqual({
      from: 'GTM',
      to: 'JPN',
      reachable: false,
      crossings: null,
      path: [],
      message: 'No land route exists between GTM and JPN.',
    });

    const missingParam = await request(app).get('/routes?from=GTM');
    expect(missingParam.status).toBe(400);
    expect(missingParam.body.error.code).toBe('VALIDATION_ERROR');

    const invalidParam = await request(app).get('/routes?from=123&to=PAN');
    expect(invalidParam.status).toBe(400);
    expect(invalidParam.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /regions/:region/ranking ranks countries, validates malicious inputs (400), and returns 404 REGION_NOT_FOUND', async () => {
    const { app } = buildTestApp();

    const ok = await request(app).get('/regions/Americas/ranking?sortBy=density&limit=5');
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({
      region: 'Americas',
      sortBy: 'density',
      count: 5,
      items: [
        { rank: 1, code: 'SLV', name: 'El Salvador', value: 308.26 },
        { rank: 2, code: 'GTM', name: 'Guatemala', value: 154.82 },
        { rank: 3, code: 'CRI', name: 'Costa Rica', value: 99.69 },
        { rank: 4, code: 'HND', name: 'Honduras', value: 88.05 },
        { rank: 5, code: 'PAN', name: 'Panama', value: 57.21 },
      ],
    });

    const badRegion = await request(app).get('/regions/Americas123/ranking?sortBy=density');
    expect(badRegion.status).toBe(400);
    expect(badRegion.body.error.code).toBe('VALIDATION_ERROR');

    const traversalRegion = await request(app).get('/regions/..%2Fetc/ranking?sortBy=density');
    expect(traversalRegion.status).toBe(400);
    expect(traversalRegion.body.error.code).toBe('VALIDATION_ERROR');

    const badSort = await request(app).get('/regions/Americas/ranking?sortBy=hack');
    expect(badSort.status).toBe(400);
    expect(badSort.body.error.code).toBe('VALIDATION_ERROR');

    const badLimit = await request(app).get('/regions/Americas/ranking?sortBy=density&limit=999');
    expect(badLimit.status).toBe(400);
    expect(badLimit.body.error.code).toBe('VALIDATION_ERROR');

    const floatLimit = await request(app).get('/regions/Americas/ranking?sortBy=density&limit=2.5');
    expect(floatLimit.status).toBe(400);
    expect(floatLimit.body.error.code).toBe('VALIDATION_ERROR');

    const unknownRegion = await request(app).get('/regions/Atlantis/ranking?sortBy=population');
    expect(unknownRegion.status).toBe(404);
    expect(unknownRegion.body).toEqual({
      error: {
        code: 'REGION_NOT_FOUND',
        message: "Region 'Atlantis' not found",
      },
    });
  });

  it('deduplicates concurrent in-flight requests to upstream when cache is empty', async () => {
    const { app, fetchAllCountries } = buildTestApp({
      fetchAllCountries: async () => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        return sampleRawCountries;
      },
    });

    const responses = await Promise.all(
      Array.from({ length: 10 }, () => request(app).get('/countries/GTM')),
    );
    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(res.body.code).toBe('GTM');
    }
    expect(fetchAllCountries).toHaveBeenCalledTimes(1);
  });

  it('returns 404 NOT_FOUND for removed /api/v1/* routes and unknown paths', async () => {
    const { app } = buildTestApp();

    const legacy = await request(app).get('/api/v1/countries');
    expect(legacy.status).toBe(404);
    expect(legacy.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Route GET /api/v1/countries not found',
      },
    });
  });

  it('maps ExternalServiceError and unexpected errors without leaking stack traces', async () => {
    const { app: upstreamFailApp } = buildTestApp({
      fetchAllCountries: async () => {
        throw new ExternalServiceError(
          'External countries service is temporarily unavailable',
          502,
        );
      },
    });

    const res502 = await request(upstreamFailApp).get('/countries/GTM');
    expect(res502.status).toBe(502);
    expect(res502.body).toEqual({
      error: {
        code: 'EXTERNAL_SERVICE_ERROR',
        message: 'External countries service is temporarily unavailable',
      },
    });

    const { app: crashApp } = buildTestApp({
      fetchAllCountries: async () => {
        throw new Error('sensitive internal db error');
      },
    });

    const res500 = await request(crashApp).get('/countries/GTM');
    expect(res500.status).toBe(500);
    expect(res500.body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });
    expect(JSON.stringify(res500.body)).not.toContain('sensitive internal');
    expect(JSON.stringify(res500.body)).not.toContain('stack');
  });

  it('returns 502/503 without leaking upstream 401 message, status, or timeout stack traces', async () => {
    const unauthorizedFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Invalid Bearer token sk-secret-999' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const unauthorizedClient = new RestCountriesClient({
      baseUrl: 'https://api.restcountries.com',
      apiKey: 'sk-secret-999',
      retryDelayMs: 1,
      fetchFn: unauthorizedFetch,
    });
    const app401 = createApp({
      client: unauthorizedClient,
      cache: new CacheService<readonly RawCountry[]>({ ttlSeconds: 86_400 }),
    });

    const res401Upstream = await request(app401).get('/countries/GTM');
    expect([502, 503]).toContain(res401Upstream.status);
    expect(res401Upstream.body).toEqual({
      error: {
        code: 'EXTERNAL_SERVICE_ERROR',
        message: expect.any(String),
      },
    });
    const raw401Body = JSON.stringify(res401Upstream.body);
    expect(raw401Body).not.toContain('401');
    expect(raw401Body).not.toContain('Invalid Bearer token');
    expect(raw401Body).not.toContain('sk-secret-999');
    expect(raw401Body).not.toContain('stack');
    expect(unauthorizedFetch).toHaveBeenCalledTimes(1);

    const timeoutFetch = vi.fn<typeof fetch>().mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortError = new Error('Provider socket hangup AbortError');
            abortError.name = 'AbortError';
            reject(abortError);
          });
        }),
    );

    const timeoutClient = new RestCountriesClient({
      baseUrl: 'https://api.restcountries.com',
      apiKey: 'sk-secret-999',
      timeoutMs: 15,
      retryDelayMs: 1,
      fetchFn: timeoutFetch,
    });
    const appTimeout = createApp({
      client: timeoutClient,
      cache: new CacheService<readonly RawCountry[]>({ ttlSeconds: 86_400 }),
    });

    const resTimeout = await request(appTimeout).get('/countries/GTM');
    expect([502, 503]).toContain(resTimeout.status);
    expect(resTimeout.body).toEqual({
      error: {
        code: 'EXTERNAL_SERVICE_ERROR',
        message: expect.any(String),
      },
    });
    const rawTimeoutBody = JSON.stringify(resTimeout.body);
    expect(rawTimeoutBody).not.toContain('AbortError');
    expect(rawTimeoutBody).not.toContain('socket hangup');
    expect(rawTimeoutBody).not.toContain('stack');
    expect(timeoutFetch).toHaveBeenCalledTimes(2);
  });

  it('enforces rate limiting with structured 429 error payload', async () => {
    const { app } = buildTestApp({ rateLimitLimit: 2 });

    await request(app).get('/health');
    await request(app).get('/health');
    const limited = await request(app).get('/health');

    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests, please try again later',
      },
    });
  });
});
