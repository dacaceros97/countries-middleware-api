import { CountryNotFoundError, RegionNotFoundError } from '../errors/appError.js';
import type {
  CountryDto,
  CountryNeighborDto,
  LandRouteDto,
  RankingSortBy,
  RawCountry,
  RawCountryCapital,
  RawCountryCurrency,
  RawCountryLanguage,
  RegionRankingDto,
  RegionRankingItemDto,
} from '../types/country.types.js';

const ALPHA3_PATTERN = /^[A-Za-z]{3}$/;
const DEFAULT_RANKING_LIMIT = 5;
const MAX_RANKING_LIMIT = 50;

export interface IndexedCountry {
  readonly code: string;
  readonly name: string;
  readonly region: string | null;
  readonly capital: string | null;
  readonly population: number | null;
  readonly areaKm2: number | null;
  readonly densityPerKm2: number | null;
  readonly currencies: string[];
  readonly languages: string[];
  readonly borders: string[];
}

export type CountryCatalog = ReadonlyMap<string, IndexedCountry>;

export interface CountryCatalogProvider {
  getRawCountries(): Promise<readonly RawCountry[]>;
}

export function normalizeAlpha3(code?: string | null): string | null {
  if (!code) {
    return null;
  }
  const trimmed = code.trim();
  if (!ALPHA3_PATTERN.test(trimmed)) {
    return null;
  }
  return trimmed.toUpperCase();
}

export function extractPrimaryCapital(
  capitals?: readonly RawCountryCapital[] | null,
): string | null {
  if (!capitals || capitals.length === 0) {
    return null;
  }

  const primary = capitals.find((capital) => capital.attributes?.primary === true);
  const candidate = primary?.name ?? capitals[0]?.name;
  const trimmed = candidate?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

export function calculateDensityPerKm2(
  population: number | null,
  areaKm2: number | null,
): number | null {
  if (
    population === null ||
    areaKm2 === null ||
    !Number.isFinite(population) ||
    !Number.isFinite(areaKm2) ||
    areaKm2 <= 0
  ) {
    return null;
  }
  return Number((population / areaKm2).toFixed(2));
}

function mapCurrencies(currencies?: readonly RawCountryCurrency[] | null): string[] {
  if (!currencies) {
    return [];
  }

  return currencies
    .map((currency) => currency.code?.trim().toUpperCase() ?? '')
    .filter((code) => code.length > 0);
}

function mapLanguages(languages?: readonly RawCountryLanguage[] | null): string[] {
  if (!languages) {
    return [];
  }

  return languages
    .map((language) => language.name?.trim() ?? '')
    .filter((name) => name.length > 0);
}

function normalizeFiniteNumber(value?: number | null): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return value;
}

export function buildCountryCatalog(rawCountries: readonly RawCountry[]): CountryCatalog {
  const catalog = new Map<string, IndexedCountry>();

  for (const raw of rawCountries) {
    const code = normalizeAlpha3(raw.codes?.alpha_3);
    if (!code) {
      continue;
    }

    const population = normalizeFiniteNumber(raw.population);
    const areaKm2 = normalizeFiniteNumber(raw.area?.kilometers);
    const borders = Array.from(
      new Set(
        (raw.borders ?? [])
          .map((border) => normalizeAlpha3(border))
          .filter((border): border is string => border !== null && border !== code),
      ),
    ).sort();

    catalog.set(code, {
      code,
      name: raw.names?.common?.trim() ?? '',
      region: raw.region?.trim() || null,
      capital: extractPrimaryCapital(raw.capitals),
      population,
      areaKm2,
      densityPerKm2: calculateDensityPerKm2(population, areaKm2),
      currencies: mapCurrencies(raw.currencies),
      languages: mapLanguages(raw.languages),
      borders,
    });
  }

  return catalog;
}

function toCountryDto(country: IndexedCountry, catalog: CountryCatalog): CountryDto {
  const neighbors: CountryNeighborDto[] = country.borders
    .map((borderCode) => catalog.get(borderCode))
    .filter((neighbor): neighbor is IndexedCountry => neighbor !== undefined)
    .map((neighbor) => ({ code: neighbor.code, name: neighbor.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));

  return {
    code: country.code,
    name: country.name,
    region: country.region,
    capital: country.capital,
    population: country.population,
    areaKm2: country.areaKm2,
    densityPerKm2: country.densityPerKm2,
    currencies: [...country.currencies],
    languages: [...country.languages],
    neighbors,
  };
}

function getMetricValue(country: IndexedCountry, sortBy: RankingSortBy): number | null {
  switch (sortBy) {
    case 'density':
      return country.densityPerKm2;
    case 'population':
      return country.population;
    case 'area':
      return country.areaKm2;
  }
}

function resolveCatalog(source: readonly RawCountry[] | CountryCatalog): CountryCatalog {
  return Array.isArray(source) ? buildCountryCatalog(source) : (source as CountryCatalog);
}

export function getCountryByCode(
  source: readonly RawCountry[] | CountryCatalog,
  code: string,
): CountryDto {
  const catalog = resolveCatalog(source);
  const normalized = code.trim().toUpperCase();
  const country = catalog.get(normalized);

  if (!country) {
    throw new CountryNotFoundError(normalized);
  }

  return toCountryDto(country, catalog);
}

export function findShortestLandRoute(
  source: readonly RawCountry[] | CountryCatalog,
  from: string,
  to: string,
): LandRouteDto {
  const catalog = resolveCatalog(source);
  const fromCode = from.trim().toUpperCase();
  const toCode = to.trim().toUpperCase();

  const origin = catalog.get(fromCode);
  if (!origin) {
    throw new CountryNotFoundError(fromCode);
  }

  const destination = catalog.get(toCode);
  if (!destination) {
    throw new CountryNotFoundError(toCode);
  }

  if (fromCode === toCode) {
    return {
      from: fromCode,
      to: toCode,
      reachable: true,
      crossings: 0,
      path: [{ code: origin.code, name: origin.name }],
    };
  }

  const queue: string[] = [fromCode];
  const visited = new Set<string>([fromCode]);
  const parent = new Map<string, string>();

  for (let head = 0; head < queue.length; head += 1) {
    const currentCode = queue[head]!;
    const current = catalog.get(currentCode);
    if (!current) {
      continue;
    }

    for (const neighborCode of current.borders) {
      if (!catalog.has(neighborCode) || visited.has(neighborCode)) {
        continue;
      }

      visited.add(neighborCode);
      parent.set(neighborCode, currentCode);

      if (neighborCode === toCode) {
        const pathCodes: string[] = [];
        let cursor: string | undefined = toCode;
        while (cursor !== undefined) {
          pathCodes.push(cursor);
          cursor = parent.get(cursor);
        }
        pathCodes.reverse();

        const path: CountryNeighborDto[] = pathCodes.map((stepCode) => {
          const node = catalog.get(stepCode)!;
          return { code: node.code, name: node.name };
        });

        return {
          from: fromCode,
          to: toCode,
          reachable: true,
          crossings: path.length - 1,
          path,
        };
      }

      queue.push(neighborCode);
    }
  }

  return {
    from: fromCode,
    to: toCode,
    reachable: false,
    crossings: null,
    path: [],
    message: `No land route exists between ${fromCode} and ${toCode}.`,
  };
}

export function getRegionRanking(
  source: readonly RawCountry[] | CountryCatalog,
  region: string,
  sortBy: RankingSortBy,
  limit = DEFAULT_RANKING_LIMIT,
): RegionRankingDto {
  const catalog = resolveCatalog(source);
  const trimmedRegion = region.trim();
  const normalizedRegion = trimmedRegion.toLowerCase();

  const regionCountries: IndexedCountry[] = [];
  for (const country of catalog.values()) {
    if (country.region?.toLowerCase() === normalizedRegion) {
      regionCountries.push(country);
    }
  }

  if (regionCountries.length === 0) {
    throw new RegionNotFoundError(trimmedRegion);
  }

  const canonicalRegion = regionCountries[0]!.region ?? trimmedRegion;
  const effectiveLimit = Math.min(Math.max(1, Math.trunc(limit)), MAX_RANKING_LIMIT);

  const ranked = regionCountries
    .map((country) => ({
      country,
      value: getMetricValue(country, sortBy),
    }))
    .filter(
      (entry): entry is { country: IndexedCountry; value: number } =>
        entry.value !== null && Number.isFinite(entry.value),
    )
    .sort((a, b) => {
      if (b.value !== a.value) {
        return b.value - a.value;
      }
      return a.country.name.localeCompare(b.country.name, 'en');
    })
    .slice(0, effectiveLimit);

  const items: RegionRankingItemDto[] = ranked.map((entry, index) => ({
    rank: index + 1,
    code: entry.country.code,
    name: entry.country.name,
    value: entry.value,
  }));

  return {
    region: canonicalRegion,
    sortBy,
    count: items.length,
    items,
  };
}

export class CountryService {
  private readonly provider: CountryCatalogProvider;

  constructor(provider: CountryCatalogProvider) {
    this.provider = provider;
  }

  public static fromRawCountries(rawCountries: readonly RawCountry[]): CountryService {
    return new CountryService({
      getRawCountries: async () => rawCountries,
    });
  }

  public async getCountryByCode(code: string): Promise<CountryDto> {
    const rawCountries = await this.provider.getRawCountries();
    return getCountryByCode(rawCountries, code);
  }

  public async findShortestLandRoute(from: string, to: string): Promise<LandRouteDto> {
    const rawCountries = await this.provider.getRawCountries();
    return findShortestLandRoute(rawCountries, from, to);
  }

  public async getRegionRanking(
    region: string,
    sortBy: RankingSortBy,
    limit?: number,
  ): Promise<RegionRankingDto> {
    const rawCountries = await this.provider.getRawCountries();
    return getRegionRanking(rawCountries, region, sortBy, limit);
  }
}
