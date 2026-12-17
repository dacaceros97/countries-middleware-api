import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

describe('env configuration', () => {
  it('parses valid environment variables and applies defaults', () => {
    const env = parseEnv({
      REST_COUNTRIES_API_KEY: 'test-secret-key',
      REST_COUNTRIES_BASE_URL: 'https://api.restcountries.com/v5/',
    });

    expect(env).toEqual({
      PORT: 3000,
      REST_COUNTRIES_API_KEY: 'test-secret-key',
      REST_COUNTRIES_BASE_URL: 'https://api.restcountries.com/v5',
      CACHE_TTL_SECONDS: 86400,
    });
  });

  it('coerces PORT and CACHE_TTL_SECONDS from strings', () => {
    const env = parseEnv({
      PORT: '8080',
      REST_COUNTRIES_API_KEY: 'key-123',
      REST_COUNTRIES_BASE_URL: 'https://api.restcountries.com/v5',
      CACHE_TTL_SECONDS: '600',
    });

    expect(env.PORT).toBe(8080);
    expect(env.CACHE_TTL_SECONDS).toBe(600);
  });

  it('throws when REST_COUNTRIES_API_KEY is missing', () => {
    expect(() =>
      parseEnv({
        REST_COUNTRIES_BASE_URL: 'https://api.restcountries.com/v5',
      }),
    ).toThrow(/REST_COUNTRIES_API_KEY/);
  });

  it('throws when REST_COUNTRIES_BASE_URL is not a valid URL', () => {
    expect(() =>
      parseEnv({
        REST_COUNTRIES_API_KEY: 'key-123',
        REST_COUNTRIES_BASE_URL: 'not-a-url',
      }),
    ).toThrow(/REST_COUNTRIES_BASE_URL/);
  });

  it('throws when PORT is out of valid range', () => {
    expect(() =>
      parseEnv({
        PORT: '70000',
        REST_COUNTRIES_API_KEY: 'key-123',
        REST_COUNTRIES_BASE_URL: 'https://api.restcountries.com/v5',
      }),
    ).toThrow(/PORT/);
  });
});
