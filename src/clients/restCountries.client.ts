import { z } from 'zod';
import { ExternalServiceError } from '../errors/appError.js';
import type { RawCountry, RawRestCountriesResponse } from '../types/country.types.js';

const RESPONSE_FIELDS =
  'codes.alpha_3,names.common,capitals,currencies,languages,borders,population,area.kilometers,region';
const PAGE_LIMIT = 100;
const MAX_PAGES = 10;
const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_RETRY_DELAY_MS = 300;
const MAX_RETRIES = 1;

const rawCountrySchema = z.object({
  codes: z
    .object({
      alpha_3: z.string().nullish(),
    })
    .nullish(),
  names: z
    .object({
      common: z.string().nullish(),
    })
    .nullish(),
  capitals: z
    .array(
      z.object({
        name: z.string().nullish(),
        attributes: z
          .object({
            primary: z.boolean().nullish(),
          })
          .nullish(),
      }),
    )
    .nullish(),
  currencies: z
    .array(
      z.object({
        code: z.string().nullish(),
        name: z.string().nullish(),
        symbol: z.string().nullish(),
      }),
    )
    .nullish(),
  languages: z
    .array(
      z.object({
        name: z.string().nullish(),
      }),
    )
    .nullish(),
  borders: z.array(z.string().nullable()).nullish(),
  population: z.number().nullish(),
  area: z
    .object({
      kilometers: z.number().nullish(),
    })
    .nullish(),
  region: z.string().nullish(),
});

const rawMetaSchema = z
  .object({
    more: z.boolean().optional(),
    limit: z.number().optional(),
    offset: z.number().optional(),
    total: z.number().optional(),
  })
  .optional();

const rawRestCountriesResponseSchema = z.object({
  data: z.object({
    objects: z.array(rawCountrySchema),
    meta: rawMetaSchema,
  }),
});

export interface CountryProviderClient {
  fetchAllCountries(): Promise<readonly RawCountry[]>;
  checkHealth(): Promise<boolean>;
}

export interface RestCountriesClientOptions {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly timeoutMs?: number;
  readonly retryDelayMs?: number;
  readonly maxPages?: number;
  readonly fetchFn?: typeof fetch;
}

export class RestCountriesClient implements CountryProviderClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly retryDelayMs: number;
  private readonly maxPages: number;
  private readonly fetchFn?: typeof fetch;

  constructor(options: RestCountriesClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.maxPages = options.maxPages ?? MAX_PAGES;
    this.fetchFn = options.fetchFn;
  }

  public async fetchAllCountries(): Promise<readonly RawCountry[]> {
    const allCountries: RawCountry[] = [];
    let offset = 0;

    for (let page = 0; page < this.maxPages; page += 1) {
      const url = this.buildCountriesUrl(PAGE_LIMIT, offset);
      const parsed = await this.fetchAndParsePage(url, MAX_RETRIES);

      allCountries.push(...parsed.data.objects);

      if (parsed.data.meta?.more !== true) {
        break;
      }

      offset += PAGE_LIMIT;
    }

    return allCountries;
  }

  public async checkHealth(): Promise<boolean> {
    const url = `${this.baseUrl}/countries/v5?response_fields=codes.alpha_3&limit=1&offset=0`;
    try {
      await this.fetchAndParsePage(url, 0);
      return true;
    } catch {
      return false;
    }
  }

  private buildCountriesUrl(limit: number, offset: number): string {
    return `${this.baseUrl}/countries/v5?response_fields=${RESPONSE_FIELDS}&limit=${limit}&offset=${offset}`;
  }

  private async fetchAndParsePage(
    url: string,
    maxRetries: number,
  ): Promise<RawRestCountriesResponse> {
    const response = await this.requestWithRetry(url, maxRetries);

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ExternalServiceError(
        'External countries service returned an invalid response',
        502,
      );
    }

    const parsed = rawRestCountriesResponseSchema.safeParse(payload);
    if (!parsed.success) {
      throw new ExternalServiceError(
        'External countries service returned an invalid response',
        502,
      );
    }

    return parsed.data;
  }

  private async requestWithRetry(url: string, maxRetries: number): Promise<Response> {
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        const response = await this.fetchWithTimeout(url);

        if (response.ok) {
          return response;
        }

        if (response.status >= 400 && response.status < 500) {
          throw new ExternalServiceError(
            'External countries service request could not be completed',
            502,
          );
        }

        if (response.status >= 500) {
          if (attempt < maxRetries) {
            await this.sleep(this.retryDelayMs);
            continue;
          }
          throw new ExternalServiceError(
            'External countries service is temporarily unavailable',
            502,
          );
        }

        throw new ExternalServiceError(
          'External countries service returned an unexpected response',
          502,
        );
      } catch (error: unknown) {
        if (error instanceof ExternalServiceError) {
          throw error;
        }

        if (attempt < maxRetries) {
          await this.sleep(this.retryDelayMs);
          continue;
        }

        throw new ExternalServiceError(
          'External countries service is temporarily unavailable',
          503,
        );
      }
    }

    throw new ExternalServiceError(
      'External countries service is temporarily unavailable',
      503,
    );
  }

  private async fetchWithTimeout(url: string): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      const fetchImpl = this.fetchFn ?? globalThis.fetch;
      return await fetchImpl(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  }
}
