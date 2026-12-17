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

export interface CountryDto {
  readonly code: string | null;
  readonly name: string;
  readonly capital: string | null;
  readonly capitals: string[];
  readonly currencies: string[];
  readonly languages: string[];
  readonly borders: string[];
  readonly population: number | null;
  readonly areaKm2: number | null;
  readonly region: string | null;
}

export interface CountryFilterParams {
  readonly region?: string;
  readonly name?: string;
  readonly language?: string;
  readonly currency?: string;
}

export interface PaginationParams {
  readonly limit: number;
  readonly offset: number;
}

export interface PaginatedResponse<T> {
  readonly data: readonly T[];
  readonly meta: {
    readonly total: number;
    readonly limit: number;
    readonly offset: number;
  };
}

export interface ApiErrorResponse {
  readonly error: {
    readonly code: string;
    readonly message: string;
  };
}
