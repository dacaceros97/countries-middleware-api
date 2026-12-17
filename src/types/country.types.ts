export interface RawCountryCodes {
  readonly alpha_3?: string | null;
}

export interface RawCountryNames {
  readonly common?: string | null;
}

export interface RawCountryCapital {
  readonly name?: string | null;
  readonly attributes?: {
    readonly primary?: boolean | null;
  } | null;
}

export interface RawCountryCurrency {
  readonly code?: string | null;
  readonly name?: string | null;
  readonly symbol?: string | null;
}

export interface RawCountryLanguage {
  readonly name?: string | null;
}

export interface RawCountryArea {
  readonly kilometers?: number | null;
}

export interface RawCountry {
  readonly codes?: RawCountryCodes | null;
  readonly names?: RawCountryNames | null;
  readonly capitals?: readonly RawCountryCapital[] | null;
  readonly currencies?: readonly RawCountryCurrency[] | null;
  readonly languages?: readonly RawCountryLanguage[] | null;
  readonly borders?: readonly (string | null)[] | null;
  readonly population?: number | null;
  readonly area?: RawCountryArea | null;
  readonly region?: string | null;
}

export interface RawRestCountriesMeta {
  readonly more?: boolean;
  readonly limit?: number;
  readonly offset?: number;
  readonly total?: number;
}

export interface RawRestCountriesResponse {
  readonly data: {
    readonly objects: readonly RawCountry[];
    readonly meta?: RawRestCountriesMeta;
  };
}

export interface CountryNeighborDto {
  readonly code: string;
  readonly name: string;
}

export interface CountryDto {
  readonly code: string;
  readonly name: string;
  readonly region: string | null;
  readonly capital: string | null;
  readonly population: number | null;
  readonly areaKm2: number | null;
  readonly densityPerKm2: number | null;
  readonly currencies: string[];
  readonly languages: string[];
  readonly neighbors: CountryNeighborDto[];
}

export interface LandRouteReachableDto {
  readonly from: string;
  readonly to: string;
  readonly reachable: true;
  readonly crossings: number;
  readonly path: CountryNeighborDto[];
}

export interface LandRouteUnreachableDto {
  readonly from: string;
  readonly to: string;
  readonly reachable: false;
  readonly crossings: null;
  readonly path: [];
  readonly message: string;
}

export type LandRouteDto = LandRouteReachableDto | LandRouteUnreachableDto;

export type RankingSortBy = 'density' | 'population' | 'area';

export interface RegionRankingItemDto {
  readonly rank: number;
  readonly code: string;
  readonly name: string;
  readonly value: number;
}

export interface RegionRankingDto {
  readonly region: string;
  readonly sortBy: RankingSortBy;
  readonly count: number;
  readonly items: RegionRankingItemDto[];
}

export interface HealthStatusDto {
  readonly status: 'ok' | 'degraded';
  readonly timestamp: string;
  readonly upstream: 'ok' | 'unavailable';
}

export interface ApiErrorResponse {
  readonly error: {
    readonly code: string;
    readonly message: string;
  };
}
