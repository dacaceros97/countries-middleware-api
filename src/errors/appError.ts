import type { ApiErrorResponse } from '../types/country.types.js';

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'COUNTRY_NOT_FOUND'
  | 'REGION_NOT_FOUND'
  | 'RATE_LIMIT_EXCEEDED'
  | 'EXTERNAL_SERVICE_ERROR'
  | 'UPSTREAM_ERROR'
  | 'UPSTREAM_TIMEOUT'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly isOperational: boolean;

  constructor(
    message: string,
    statusCode: number,
    code: ErrorCode,
    isOperational = true,
  ) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  public toJSON(): ApiErrorResponse {
    return {
      error: {
        code: this.code,
        message: this.message,
      },
    };
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Invalid request parameters') {
    super(message, 400, 'VALIDATION_ERROR');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND');
  }
}

export class CountryNotFoundError extends AppError {
  constructor(code: string) {
    super(`Country with code '${code}' not found`, 404, 'COUNTRY_NOT_FOUND');
  }
}

export class RegionNotFoundError extends AppError {
  constructor(region: string) {
    super(`Region '${region}' not found`, 404, 'REGION_NOT_FOUND');
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many requests, please try again later') {
    super(message, 429, 'RATE_LIMIT_EXCEEDED');
  }
}

export class ExternalServiceError extends AppError {
  constructor(
    message = 'External countries service is temporarily unavailable',
    statusCode: 502 | 503 = 502,
  ) {
    super(message, statusCode, 'EXTERNAL_SERVICE_ERROR');
  }
}

export class UpstreamError extends AppError {
  constructor(message = 'Failed to fetch data from upstream provider') {
    super(message, 502, 'UPSTREAM_ERROR');
  }
}

export class UpstreamTimeoutError extends AppError {
  constructor(message = 'Upstream provider request timed out') {
    super(message, 504, 'UPSTREAM_TIMEOUT');
  }
}

export class InternalServerError extends AppError {
  constructor(message = 'Internal server error') {
    super(message, 500, 'INTERNAL_ERROR', false);
  }
}
