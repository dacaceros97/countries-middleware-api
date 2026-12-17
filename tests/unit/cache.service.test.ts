import { describe, expect, it, vi } from 'vitest';
import {
  CacheService,
  DEFAULT_CACHE_TTL_SECONDS,
} from '../../src/services/cache.service.js';

describe('CacheService', () => {
  it('defaults TTL to 24 hours (86400 seconds)', () => {
    let currentTime = 1_000_000;
    const cache = new CacheService<string>({
      now: () => currentTime,
    });

    expect(DEFAULT_CACHE_TTL_SECONDS).toBe(86_400);

    cache.set('countries', 'loaded');
    currentTime += 86_400 * 1000 - 1;
    expect(cache.get('countries')).toBe('loaded');

    currentTime += 1;
    expect(cache.get('countries')).toBeUndefined();
  });

  it('stores and retrieves values before TTL expires', () => {
    let currentTime = 1_000_000;
    const cache = new CacheService<string>({
      ttlSeconds: 60,
      now: () => currentTime,
    });

    cache.set('k1', 'value-1');
    expect(cache.has('k1')).toBe(true);
    expect(cache.get('k1')).toBe('value-1');

    currentTime += 59_999;
    expect(cache.get('k1')).toBe('value-1');

    currentTime += 1;
    expect(cache.get('k1')).toBeUndefined();
    expect(cache.has('k1')).toBe(false);
  });

  it('evicts the oldest entry when maxEntries is reached', () => {
    const cache = new CacheService<number>({
      ttlSeconds: 60,
      maxEntries: 2,
    });

    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);

    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')).toBe(2);
    expect(cache.get('c')).toBe(3);
  });

  it('supports delete and clear', () => {
    const cache = new CacheService<string>({ ttlSeconds: 60 });
    cache.set('a', '1');
    cache.set('b', '2');

    expect(cache.delete('a')).toBe(true);
    expect(cache.get('a')).toBeUndefined();

    cache.clear();
    expect(cache.get('b')).toBeUndefined();
  });

  it('deduplicates 10 simultaneous in-flight requests on empty cache into a single loader call', async () => {
    const cache = new CacheService<string[]>({ ttlSeconds: 60 });
    let resolveLoader!: (value: string[]) => void;

    const loader = vi.fn(
      () =>
        new Promise<string[]>((resolve) => {
          resolveLoader = resolve;
        }),
    );

    const requests = Array.from({ length: 10 }, () =>
      cache.getOrSet('countries:all', loader),
    );

    expect(loader).toHaveBeenCalledTimes(1);

    resolveLoader(['GTM', 'CRI', 'PAN']);
    const results = await Promise.all(requests);

    expect(loader).toHaveBeenCalledTimes(1);
    for (const result of results) {
      expect(result).toEqual(['GTM', 'CRI', 'PAN']);
    }

    const cachedResult = await cache.getOrSet('countries:all', loader);
    expect(cachedResult).toEqual(['GTM', 'CRI', 'PAN']);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('clears in-flight entry on rejection so subsequent calls can retry', async () => {
    const cache = new CacheService<string>({ ttlSeconds: 60 });
    const loader = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('temporary failure'))
      .mockResolvedValueOnce('recovered');

    await expect(
      Promise.all([
        cache.getOrSet('k', loader),
        cache.getOrSet('k', loader),
      ]),
    ).rejects.toThrow('temporary failure');

    expect(loader).toHaveBeenCalledTimes(1);
    expect(cache.get('k')).toBeUndefined();

    const result = await cache.getOrSet('k', loader);
    expect(result).toBe('recovered');
    expect(loader).toHaveBeenCalledTimes(2);
  });
});
