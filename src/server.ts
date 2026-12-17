import { createApp } from './app.js';
import { RestCountriesClient } from './clients/restCountries.client.js';
import { loadEnv } from './config/env.js';
import { CacheService } from './services/cache.service.js';
import type { RawCountry } from './types/country.types.js';

const env = loadEnv();

const client = new RestCountriesClient({
  baseUrl: env.REST_COUNTRIES_BASE_URL,
  apiKey: env.REST_COUNTRIES_API_KEY,
});

const cache = new CacheService<readonly RawCountry[]>({
  ttlSeconds: env.CACHE_TTL_SECONDS,
});

const app = createApp({ client, cache });

const server = app.listen(env.PORT, () => {
  process.stdout.write(`countries-middleware-api listening on port ${env.PORT}\n`);
});

function shutdown(signal: string): void {
  process.stdout.write(`Received ${signal}, shutting down gracefully\n`);
  server.close((error) => {
    if (error) {
      process.stderr.write(`Error during shutdown: ${error.message}\n`);
      process.exit(1);
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
