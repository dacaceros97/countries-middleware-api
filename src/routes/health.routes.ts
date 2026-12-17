import { Router } from 'express';
import type { CountryProviderClient } from '../clients/restCountries.client.js';
import type { HealthStatusDto } from '../types/country.types.js';

export interface HealthRouterDependencies {
  readonly client: CountryProviderClient;
}

export function createHealthRouter(deps: HealthRouterDependencies): Router {
  const router = Router();

  router.get('/health', async (_req, res, next) => {
    try {
      const upstreamOk = await deps.client.checkHealth();
      const payload: HealthStatusDto = {
        status: upstreamOk ? 'ok' : 'degraded',
        timestamp: new Date().toISOString(),
        upstream: upstreamOk ? 'ok' : 'unavailable',
      };
      res.status(upstreamOk ? 200 : 503).json(payload);
    } catch (error: unknown) {
      next(error);
    }
  });

  return router;
}
