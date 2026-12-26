import type { NextFunction, Request, Response } from 'express';

const PROTECTED_AUTH_PATHS = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/register',
  '/api/v1/auth/refresh',
]);

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

/**
 * Middleware ringan tanpa dependency tambahan untuk memasang
 * HTTP security headers pada setiap respons tanpa mengganggu Swagger /api/docs.
 */
export function securityHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
}

/**
 * Factory rate limiter in-memory ringan untuk endpoint autentikasi sensitif
 * (/api/v1/auth/login, /api/v1/auth/register, /api/v1/auth/refresh).
 * Mengembalikan HTTP 429 dan header Retry-After dalam detik saat batas terlampaui.
 */
export function createAuthRateLimitMiddleware(options?: {
  maxRequests?: number;
  windowMs?: number;
  nowFn?: () => number;
}) {
  const maxRequests =
    options?.maxRequests ??
    (Number(process.env.AUTH_RATE_LIMIT_MAX) > 0
      ? Number(process.env.AUTH_RATE_LIMIT_MAX)
      : 10);
  const windowMs =
    options?.windowMs ??
    (Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS) > 0
      ? Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS)
      : 60_000);
  const nowFn = options?.nowFn ?? (() => Date.now());
  const buckets = new Map<string, RateLimitBucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const path = req.path.replace(/\/+$/, '');
    if (req.method !== 'POST' || !PROTECTED_AUTH_PATHS.has(path)) {
      next();
      return;
    }

    const now = nowFn();
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${clientIp}:${path}`;

    const existing = buckets.get(key);
    if (!existing || now >= existing.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      // Pembersihan berkala ringan agar map tidak tumbuh tanpa batas
      if (buckets.size > 10_000) {
        for (const [bucketKey, bucket] of buckets) {
          if (now >= bucket.resetAt) buckets.delete(bucketKey);
        }
      }
      next();
      return;
    }

    if (existing.count >= maxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000),
      );
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        statusCode: 429,
        message: 'Terlalu banyak percobaan. Silakan coba lagi beberapa saat.',
        error: 'Too Many Requests',
      });
      return;
    }

    existing.count += 1;
    next();
  };
}
