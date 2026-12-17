import express, { type Express } from 'express';
import type { CountryProviderClient } from './clients/restCountries.client.js';
import {
  globalErrorHandler,
  notFoundHandler,
} from './middlewares/errorHandler.middleware.js';
import {
  createCorsMiddleware,
  createHelmetMiddleware,
  createRateLimiter,
  type RateLimiterOptions,
} from './middlewares/security.middleware.js';
import { createCountriesRouter } from './routes/countries.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import type { CacheService } from './services/cache.service.js';
import { CountryService } from './services/country.service.js';
import type { RawCountry } from './types/country.types.js';

const COUNTRIES_CACHE_KEY = 'countries:all';

export interface AppDependencies {
  readonly client: CountryProviderClient;
  readonly cache: CacheService<readonly RawCountry[]>;
  readonly countryService?: CountryService;
  readonly rateLimit?: RateLimiterOptions;
  readonly corsOrigins?: readonly string[];
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  const countryService =
    deps.countryService ??
    new CountryService({
      getRawCountries: () =>
        deps.cache.getOrSet(COUNTRIES_CACHE_KEY, () => deps.client.fetchAllCountries()),
    });

  app.disable('x-powered-by');
  app.use(createHelmetMiddleware());
  app.use(createCorsMiddleware(deps.corsOrigins));
  app.use(createRateLimiter(deps.rateLimit));
  app.use(express.json({ limit: '16kb' }));

  app.use(createHealthRouter({ client: deps.client }));
  app.use(createCountriesRouter({ countryService }));

  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
}
