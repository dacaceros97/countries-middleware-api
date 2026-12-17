import type { Request, RequestHandler } from 'express';
import type { ZodType, ZodTypeDef } from 'zod';
import { ValidationError } from '../errors/appError.js';

type ValidationTarget = 'query' | 'params' | 'body';

export interface RequestValidator<T> {
  readonly middleware: RequestHandler;
  get(req: Request): T;
}

export function createRequestValidator<TOutput, TInput = unknown>(
  target: ValidationTarget,
  schema: ZodType<TOutput, ZodTypeDef, TInput>,
): RequestValidator<TOutput> {
  const store = new WeakMap<Request, TOutput>();

  const middleware: RequestHandler = (req, _res, next) => {
    const result = schema.safeParse(req[target]);
    if (!result.success) {
      const message = result.error.issues
        .map((issue) => `${issue.path.join('.') || target}: ${issue.message}`)
        .join('; ');
      next(new ValidationError(message));
      return;
    }

    store.set(req, result.data);
    next();
  };

  const get = (req: Request): TOutput => {
    const value = store.get(req);
    if (value === undefined) {
      throw new ValidationError(`Validated ${target} not found on request`);
    }
    return value;
  };

  return { middleware, get };
}
