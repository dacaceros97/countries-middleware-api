import { describe, expect, it, vi } from 'vitest';
import { RestCountriesClient } from '../../src/clients/restCountries.client.js';
import { ExternalServiceError } from '../../src/errors/appError.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('RestCountriesClient', () => {
  const baseUrl = 'https://api.restcountries.com';
  const apiKey = 'secret-test-key';

  it('fetches all pages using exact v5 query, Bearer auth, and tolerates empty alpha_3/null fields', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            objects: [
              {
                codes: { alpha_3: 'GTM' },
                names: { common: 'Guatemala' },
                capitals: [{ name: 'Guatemala City', attributes: { primary: true } }],
                currencies: [{ code: 'GTQ', name: 'Guatemalan quetzal', symbol: 'Q' }],
                languages: [{ name: 'Spanish' }],
                borders: ['BLZ', 'SLV', 'HND', 'MEX'],
                population: 16858333,
                area: { kilometers: 108889 },
                region: 'Americas',
              },
            ],
            meta: { more: true, limit: 100, offset: 0, total: 2 },
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            objects: [
              {
                codes: { alpha_3: '' },
                names: { common: 'Abkhazia' },
                capitals: null,
                currencies: null,
                languages: null,
                borders: null,
                population: null,
                area: null,
                region: null,
              },
            ],
            meta: { more: false, limit: 100, offset: 100, total: 2 },
          },
        }),
      );

    const client = new RestCountriesClient({
      baseUrl,
      apiKey,
      retryDelayMs: 1,
      fetchFn: fetchMock,
    });

    const countries = await client.fetchAllCountries();

    expect(countries).toHaveLength(2);
    expect(countries[0]?.codes?.alpha_3).toBe('GTM');
    expect(countries[1]?.codes?.alpha_3).toBe('');
    expect(countries[1]?.names?.common).toBe('Abkhazia');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://api.restcountries.com/countries/v5?response_fields=codes.alpha_3,names.common,capitals,currencies,languages,borders,population,area.kilometers,region&limit=100&offset=0',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: 'Bearer secret-test-key',
        }),
        signal: expect.any(AbortSignal),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://api.restcountries.com/countries/v5?response_fields=codes.alpha_3,names.common,capitals,currencies,languages,borders,population,area.kilometers,region&limit=100&offset=100',
      expect.any(Object),
    );
  });

  it('enforces the 10-page safety limit when meta.more stays true', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () =>
      jsonResponse({
        data: {
          objects: [{ codes: { alpha_3: 'CRI' }, names: { common: 'Costa Rica' } }],
          meta: { more: true },
        },
      }),
    );

    const client = new RestCountriesClient({
      baseUrl,
      apiKey,
      retryDelayMs: 1,
      fetchFn: fetchMock,
    });

    const countries = await client.fetchAllCountries();

    expect(fetchMock).toHaveBeenCalledTimes(10);
    expect(countries).toHaveLength(10);
  });

  it('retries exactly once on HTTP 5xx and succeeds if retry succeeds', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ error: 'Upstream boom' }, 503))
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            objects: [{ codes: { alpha_3: 'PAN' }, names: { common: 'Panama' } }],
            meta: { more: false },
          },
        }),
      );

    const client = new RestCountriesClient({
      baseUrl,
      apiKey,
      retryDelayMs: 1,
      fetchFn: fetchMock,
    });

    const countries = await client.fetchAllCountries();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(countries).toHaveLength(1);
    expect(countries[0]?.codes?.alpha_3).toBe('PAN');
  });

  it('retries once on persistent 5xx then throws ExternalServiceError without leaking status or body', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async () =>
        jsonResponse({ detail: 'secret-provider-stacktrace-503' }, 503),
      );

    const client = new RestCountriesClient({
      baseUrl,
      apiKey,
      retryDelayMs: 1,
      fetchFn: fetchMock,
    });

    await expect(client.fetchAllCountries()).rejects.toThrow(ExternalServiceError);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    try {
      await client.fetchAllCountries();
    } catch (error) {
      expect(error).toBeInstanceOf(ExternalServiceError);
      const err = error as ExternalServiceError;
      expect([502, 503]).toContain(err.statusCode);
      expect(err.message).not.toContain('503');
      expect(err.message).not.toContain('secret-provider-stacktrace');
    }
  });

  it('never retries on HTTP 4xx (e.g. 401/403) and throws ExternalServiceError without leaking details', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ message: 'Invalid API key XYZ' }, 401));

    const client = new RestCountriesClient({
      baseUrl,
      apiKey,
      retryDelayMs: 1,
      fetchFn: fetchMock,
    });

    let caught: unknown;
    try {
      await client.fetchAllCountries();
    } catch (error) {
      caught = error;
    }

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(caught).toBeInstanceOf(ExternalServiceError);
    const err = caught as ExternalServiceError;
    expect([502, 503]).toContain(err.statusCode);
    expect(err.message).not.toContain('401');
    expect(err.message).not.toContain('Invalid API key');
  });

  it('retries once on network failure or AbortController timeout then throws ExternalServiceError (503)', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortError = new Error('The operation was aborted');
            abortError.name = 'AbortError';
            reject(abortError);
          });
        }),
    );

    const client = new RestCountriesClient({
      baseUrl,
      apiKey,
      timeoutMs: 20,
      retryDelayMs: 5,
      fetchFn: fetchMock,
    });

    let caught: unknown;
    try {
      await client.fetchAllCountries();
    } catch (error) {
      caught = error;
    }

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(caught).toBeInstanceOf(ExternalServiceError);
    expect((caught as ExternalServiceError).statusCode).toBe(503);
  });

  it('retries once on network error and succeeds if retry recovers', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('fetch failed: ECONNRESET'))
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            objects: [{ codes: { alpha_3: 'GTM' }, names: { common: 'Guatemala' } }],
            meta: { more: false },
          },
        }),
      );

    const client = new RestCountriesClient({
      baseUrl,
      apiKey,
      retryDelayMs: 1,
      fetchFn: fetchMock,
    });

    const countries = await client.fetchAllCountries();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(countries).toHaveLength(1);
    expect(countries[0]?.codes?.alpha_3).toBe('GTM');
  });

  it('enforces the default 8-second AbortController timeout', async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn<typeof fetch>().mockImplementation(
        (_input, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const abortError = new Error('The operation was aborted');
              abortError.name = 'AbortError';
              reject(abortError);
            });
          }),
      );

      const client = new RestCountriesClient({
        baseUrl,
        apiKey,
        fetchFn: fetchMock,
      });

      const promise = client.fetchAllCountries();
      const expectation = expect(promise).rejects.toThrow(ExternalServiceError);

      await vi.advanceTimersByTimeAsync(8_000);
      await vi.advanceTimersByTimeAsync(300);
      await vi.advanceTimersByTimeAsync(8_000);

      await expectation;
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('exposes a lightweight checkHealth() method with limit=1', async () => {
    const okFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        data: {
          objects: [{ codes: { alpha_3: 'GTM' } }],
          meta: { more: true },
        },
      }),
    );

    const healthyClient = new RestCountriesClient({
      baseUrl,
      apiKey,
      fetchFn: okFetch,
    });

    expect(await healthyClient.checkHealth()).toBe(true);
    expect(okFetch).toHaveBeenCalledWith(
      'https://api.restcountries.com/countries/v5?response_fields=codes.alpha_3&limit=1&offset=0',
      expect.objectContaining({ method: 'GET' }),
    );

    const failingFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ error: 'down' }, 503));
    const unhealthyClient = new RestCountriesClient({
      baseUrl,
      apiKey,
      fetchFn: failingFetch,
    });

    expect(await unhealthyClient.checkHealth()).toBe(false);
    expect(failingFetch).toHaveBeenCalledTimes(1);
  });
});
