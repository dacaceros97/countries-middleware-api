import { Router } from 'express';
import { z } from 'zod';
import { createRequestValidator } from '../middlewares/validate.middleware.js';
import type { CountryService } from '../services/country.service.js';

const alpha3Schema = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{3}$/, 'must be a 3-letter ISO alpha-3 code');

const countryCodeParamsSchema = z.object({
  code: alpha3Schema,
});

const landRouteQuerySchema = z.object({
  from: alpha3Schema,
  to: alpha3Schema,
});

const regionParamsSchema = z.object({
  region: z
    .string()
    .trim()
    .min(1, 'region is required')
    .max(40, 'region must be at most 40 characters')
    .regex(/^[A-Za-z ]+$/, 'region must contain only letters and spaces'),
});

const strictLimitSchema = z
  .union([
    z.undefined(),
    z.string().regex(/^\d+$/, 'limit must be an integer between 1 and 50'),
  ])
  .transform((value) => (value === undefined ? 5 : Number.parseInt(value, 10)))
  .pipe(z.number().int().min(1).max(50));

const regionRankingQuerySchema = z.object({
  sortBy: z.enum(['density', 'population', 'area']),
  limit: strictLimitSchema,
});

const validateCountryCodeParams = createRequestValidator('params', countryCodeParamsSchema);
const validateLandRouteQuery = createRequestValidator('query', landRouteQuerySchema);
const validateRegionParams = createRequestValidator('params', regionParamsSchema);
const validateRegionRankingQuery = createRequestValidator('query', regionRankingQuerySchema);

export interface CountriesRouterDependencies {
  readonly countryService: CountryService;
}

export function createCountriesRouter(deps: CountriesRouterDependencies): Router {
  const router = Router();

  router.get(
    '/countries/:code',
    validateCountryCodeParams.middleware,
    async (req, res, next) => {
      try {
        const { code } = validateCountryCodeParams.get(req);
        const country = await deps.countryService.getCountryByCode(code);
        res.status(200).json(country);
      } catch (error: unknown) {
        next(error);
      }
    },
  );

  router.get('/routes', validateLandRouteQuery.middleware, async (req, res, next) => {
    try {
      const { from, to } = validateLandRouteQuery.get(req);
      const route = await deps.countryService.findShortestLandRoute(from, to);
      res.status(200).json(route);
    } catch (error: unknown) {
      next(error);
    }
  });

  router.get(
    '/regions/:region/ranking',
    validateRegionParams.middleware,
    validateRegionRankingQuery.middleware,
    async (req, res, next) => {
      try {
        const { region } = validateRegionParams.get(req);
        const { sortBy, limit } = validateRegionRankingQuery.get(req);
        const ranking = await deps.countryService.getRegionRanking(region, sortBy, limit);
        res.status(200).json(ranking);
      } catch (error: unknown) {
        next(error);
      }
    },
  );

  return router;
}
