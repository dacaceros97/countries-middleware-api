import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import {
  AppError,
  InternalServerError,
  NotFoundError,
  ValidationError,
} from '../errors/appError.js';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new NotFoundError(`Route ${req.method} ${req.path} not found`));
};

export const globalErrorHandler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json(err.toJSON());
    return;
  }

  if (err instanceof ZodError) {
    const message = err.issues
      .map((issue) => `${issue.path.join('.') || 'request'}: ${issue.message}`)
      .join('; ');
    const validationError = new ValidationError(message);
    res.status(validationError.statusCode).json(validationError.toJSON());
    return;
  }

  if (err instanceof SyntaxError && 'status' in err) {
    const validationError = new ValidationError('Malformed JSON payload');
    res.status(validationError.statusCode).json(validationError.toJSON());
    return;
  }

  const internalError = new InternalServerError();
  res.status(internalError.statusCode).json(internalError.toJSON());
};
