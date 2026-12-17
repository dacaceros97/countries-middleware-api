import 'dotenv/config';
import { z } from 'zod';

export const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  REST_COUNTRIES_API_KEY: z.string().trim().min(1, 'REST_COUNTRIES_API_KEY is required'),
  REST_COUNTRIES_BASE_URL: z
    .string()
    .trim()
    .url('REST_COUNTRIES_BASE_URL must be a valid URL')
    .transform((url) => url.replace(/\/+$/, '')),
  CACHE_TTL_SECONDS: z.coerce.number().int().min(1).max(604800).default(86400),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}

export function loadEnv(): Env {
  return parseEnv(process.env);
}
