import { describe, expect, it } from 'vitest';
import { CountryNotFoundError, RegionNotFoundError } from '../../src/errors/appError.js';
import {
  buildCountryCatalog,
  calculateDensityPerKm2,
  CountryService,
  extractPrimaryCapital,
  findShortestLandRoute,
  getCountryByCode,
  getRegionRanking,
  normalizeAlpha3,
} from '../../src/services/country.service.js';
import type { RawCountry } from '../../src/types/country.types.js';

const sampleCatalog: readonly RawCountry[] = [
  {
    codes: { alpha_3: 'gtm' },
    names: { common: 'Guatemala' },
    capitals: [{ name: 'Guatemala City', attributes: { primary: true } }],
    currencies: [
      { code: 'gtq', name: 'Guatemalan quetzal', symbol: 'Q' },
      { code: '', name: 'Empty' },
      { code: null, name: 'Null' },
    ],
    languages: [{ name: 'Spanish' }, { name: '' }, { name: null }],
    borders: ['SLV', 'HND', 'MEX', 'ORPHAN', 'XXX'],
    population: 16858333,
    area: { kilometers: 108889 },
    region: 'Americas',
  },
  {
    codes: { alpha_3: 'SLV' },
    names: { common: 'El Salvador' },
    capitals: [{ name: 'San Salvador' }],
    currencies: [{ code: 'USD', name: 'United States dollar' }],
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
    currencies: [{ code: 'HNL', name: 'Honduran lempira' }],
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
    currencies: [{ code: 'NIO', name: 'Nicaraguan córdoba' }],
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
    currencies: [{ code: 'CRC', name: 'Costa Rican colón' }],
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
    currencies: [{ code: 'PAB', name: 'Panamanian balboa' }, { code: 'USD' }],
    languages: [{ name: 'Spanish' }],
    borders: ['CRI'],
    population: 4314768,
    area: { kilometers: 75417 },
    region: 'Americas',
  },
  {
    codes: { alpha_3: 'MEX' },
    names: { common: 'Mexico' },
    capitals: [{ name: 'Mexico City', attributes: { primary: true } }],
    currencies: [{ code: 'MXN' }],
    languages: [{ name: 'Spanish' }],
    borders: ['GTM'],
    population: 128932753,
    area: { kilometers: 1964375 },
    region: 'Americas',
  },
  {
    codes: { alpha_3: 'ZAF' },
    names: { common: 'South Africa' },
    capitals: [
      { name: 'Cape Town', attributes: { primary: false } },
      { name: 'Pretoria', attributes: { primary: true } },
      { name: 'Bloemfontein' },
    ],
    currencies: [{ code: 'ZAR' }],
    languages: [{ name: 'English' }, { name: 'Zulu' }],
    borders: [],
    population: 59308690,
    area: { kilometers: 1221037 },
    region: 'Africa',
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
    codes: { alpha_3: 'ATA' },
    names: { common: 'Antarctica' },
    capitals: [],
    currencies: null,
    languages: null,
    borders: null,
    population: 1000,
    area: { kilometers: 0 },
    region: 'Americas',
  },
  {
    codes: { alpha_3: 'UNK' },
    names: { common: 'Unknown Land' },
    population: null,
    area: { kilometers: null },
    region: 'Americas',
  },
  {
    codes: { alpha_3: '' },
    names: { common: 'Abkhazia' },
    capitals: [{ name: 'Sukhumi' }],
    population: 999999999,
    area: { kilometers: 8660 },
    region: 'Asia',
  },
  {
    codes: { alpha_3: '12A' },
    names: { common: 'Invalid Code Territory' },
    region: 'Asia',
  },
];

describe('country.service catalog normalization', () => {
  it('validates and normalizes alpha-3 codes strictly to /^[A-Za-z]{3}$/', () => {
    expect(normalizeAlpha3(' gtm ')).toBe('GTM');
    expect(normalizeAlpha3('')).toBeNull();
    expect(normalizeAlpha3('   ')).toBeNull();
    expect(normalizeAlpha3('12A')).toBeNull();
    expect(normalizeAlpha3('ABCD')).toBeNull();
    expect(normalizeAlpha3(null)).toBeNull();
    expect(normalizeAlpha3(undefined)).toBeNull();
  });

  it('discards records with empty or invalid alpha_3 codes when indexing and excludes them from rankings', () => {
    const catalog = buildCountryCatalog(sampleCatalog);
    expect(catalog.has('GTM')).toBe(true);
    expect(catalog.has('')).toBe(false);
    expect(catalog.has('12A')).toBe(false);
    expect(catalog.size).toBe(11);

    const asiaRanking = getRegionRanking(sampleCatalog, 'Asia', 'population', 5);
    expect(asiaRanking.count).toBe(1);
    expect(asiaRanking.items.map((item) => item.code)).toEqual(['JPN']);
  });

  it('extracts primary capital with fallback to first capital and null', () => {
    const zaf = sampleCatalog.find((c) => c.codes?.alpha_3 === 'ZAF');
    const slv = sampleCatalog.find((c) => c.codes?.alpha_3 === 'SLV');

    expect(extractPrimaryCapital(zaf?.capitals)).toBe('Pretoria');
    expect(extractPrimaryCapital(slv?.capitals)).toBe('San Salvador');
    expect(extractPrimaryCapital([])).toBeNull();
    expect(extractPrimaryCapital(null)).toBeNull();
  });

  it('calculates densityPerKm2 rounded to 2 decimals and returns null when invalid', () => {
    expect(calculateDensityPerKm2(16858333, 108889)).toBe(154.82);
    expect(calculateDensityPerKm2(1000, 0)).toBeNull();
    expect(calculateDensityPerKm2(null, 500)).toBeNull();
    expect(calculateDensityPerKm2(500, null)).toBeNull();
    expect(calculateDensityPerKm2(Number.NaN, 100)).toBeNull();
  });
});

describe('getCountryByCode', () => {
  it('returns the exact CountryDto contract with alphabetically sorted resolved neighbors', () => {
    const dto = getCountryByCode(sampleCatalog, 'gtm');

    expect(dto).toEqual({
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
        { code: 'MEX', name: 'Mexico' },
      ],
    });
  });

  it('returns null densityPerKm2 when areaKm2 is 0 or population/area are null', () => {
    expect(getCountryByCode(sampleCatalog, 'ATA').densityPerKm2).toBeNull();
    expect(getCountryByCode(sampleCatalog, 'UNK').densityPerKm2).toBeNull();
  });

  it('throws CountryNotFoundError (404 COUNTRY_NOT_FOUND) for unknown country code', () => {
    let caught: unknown;
    try {
      getCountryByCode(sampleCatalog, 'zzz');
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(CountryNotFoundError);
    const err = caught as CountryNotFoundError;
    expect(err.statusCode).toBe(404);
    expect(err.code).toBe('COUNTRY_NOT_FOUND');
  });
});

describe('findShortestLandRoute', () => {
  it('returns 0 crossings and single-node path when from === to', () => {
    const route = findShortestLandRoute(sampleCatalog, 'gtm', 'GTM');

    expect(route).toEqual({
      from: 'GTM',
      to: 'GTM',
      reachable: true,
      crossings: 0,
      path: [{ code: 'GTM', name: 'Guatemala' }],
    });
  });

  it('finds the shortest land route via BFS from GTM to PAN', () => {
    const route = findShortestLandRoute(sampleCatalog, 'gtm', 'pan');

    expect(route).toEqual({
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
  });

  it('returns structured unreachable response when no land route exists (GTM to JPN)', () => {
    const route = findShortestLandRoute(sampleCatalog, 'GTM', 'jpn');

    expect(route).toEqual({
      from: 'GTM',
      to: 'JPN',
      reachable: false,
      crossings: null,
      path: [],
      message: 'No land route exists between GTM and JPN.',
    });
  });

  it('throws CountryNotFoundError (404) if either origin or destination does not exist', () => {
    expect(() => findShortestLandRoute(sampleCatalog, 'ZZZ', 'PAN')).toThrow(
      CountryNotFoundError,
    );
    expect(() => findShortestLandRoute(sampleCatalog, 'GTM', 'ZZZ')).toThrow(
      CountryNotFoundError,
    );
  });
});

describe('getRegionRanking', () => {
  it('ranks a region case-insensitively by density, filtering invalid entries, default limit 5', () => {
    const ranking = getRegionRanking(sampleCatalog, 'americas', 'density');

    expect(ranking.region).toBe('Americas');
    expect(ranking.sortBy).toBe('density');
    expect(ranking.count).toBe(5);
    expect(ranking.items).toEqual([
      { rank: 1, code: 'SLV', name: 'El Salvador', value: 308.26 },
      { rank: 2, code: 'GTM', name: 'Guatemala', value: 154.82 },
      { rank: 3, code: 'CRI', name: 'Costa Rica', value: 99.69 },
      { rank: 4, code: 'HND', name: 'Honduras', value: 88.05 },
      { rank: 5, code: 'MEX', name: 'Mexico', value: 65.64 },
    ]);
  });

  it('supports sorting by population and area with custom limit', () => {
    const byPop = getRegionRanking(sampleCatalog, 'AMERICAS', 'population', 2);
    expect(byPop).toEqual({
      region: 'Americas',
      sortBy: 'population',
      count: 2,
      items: [
        { rank: 1, code: 'MEX', name: 'Mexico', value: 128932753 },
        { rank: 2, code: 'GTM', name: 'Guatemala', value: 16858333 },
      ],
    });

    const byArea = getRegionRanking(sampleCatalog, 'Americas', 'area', 3);
    expect(byArea.items.map((item) => item.code)).toEqual(['MEX', 'NIC', 'HND']);
    expect(byArea.items.map((item) => item.rank)).toEqual([1, 2, 3]);
  });

  it('caps limit at 50 and excludes null/NaN metrics', () => {
    const manyCountries: RawCountry[] = Array.from({ length: 60 }, (_, idx) => ({
      codes: {
        alpha_3:
          String.fromCharCode(65 + Math.floor(idx / 26)) +
          String.fromCharCode(65 + (idx % 26)) +
          'A',
      },
      names: { common: `Country ${idx}` },
      population: idx === 0 ? Number.NaN : (idx + 1) * 1000,
      area: { kilometers: 100 },
      region: 'TestRegion',
    }));

    const ranking = getRegionRanking(manyCountries, 'testregion', 'population', 100);
    expect(ranking.count).toBe(50);
    expect(ranking.items).toHaveLength(50);
    expect(ranking.items[0]?.rank).toBe(1);
    expect(ranking.items[49]?.rank).toBe(50);
  });

  it('throws RegionNotFoundError (404 REGION_NOT_FOUND) for unknown region', () => {
    let caught: unknown;
    try {
      getRegionRanking(sampleCatalog, 'Atlantis', 'density');
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(RegionNotFoundError);
    const err = caught as RegionNotFoundError;
    expect(err.statusCode).toBe(404);
    expect(err.code).toBe('REGION_NOT_FOUND');
  });
});

describe('CountryService injected provider wrapper', () => {
  it('executes getCountryByCode, findShortestLandRoute, and getRegionRanking without network', async () => {
    const service = CountryService.fromRawCountries(sampleCatalog);

    const country = await service.getCountryByCode('zaf');
    expect(country.capital).toBe('Pretoria');
    expect(country.currencies).toEqual(['ZAR']);

    const route = await service.findShortestLandRoute('GTM', 'CRI');
    expect(route.reachable).toBe(true);
    expect(route.crossings).toBe(3);

    const ranking = await service.getRegionRanking('Asia', 'population', 5);
    expect(ranking.count).toBe(1);
    expect(ranking.items[0]?.code).toBe('JPN');
  });
});
