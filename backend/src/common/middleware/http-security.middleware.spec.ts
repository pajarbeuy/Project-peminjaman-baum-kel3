import type { NextFunction, Request, Response } from 'express';
import {
  createAuthRateLimitMiddleware,
  securityHeadersMiddleware,
} from './http-security.middleware';

function createMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown;
  const res = {
    setHeader: jest.fn((key: string, value: string) => {
      headers[key] = value;
    }),
    status: jest.fn((code: number) => {
      statusCode = code;
      return res;
    }),
    json: jest.fn((payload: unknown) => {
      body = payload;
      return res;
    }),
  } as unknown as Response;
  return {
    res,
    headers,
    getStatus: () => statusCode,
    getBody: () => body,
  };
}

describe('http-security.middleware (PB-37)', () => {
  it('memasang security headers X-Content-Type-Options, X-Frame-Options, dan Referrer-Policy', () => {
    const { res, headers } = createMockRes();
    const next = jest.fn() as NextFunction;

    securityHeadersMiddleware({} as Request, res, next);

    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('membatasi endpoint auth sensitif dengan HTTP 429 dan Retry-After, lalu reset setelah window', () => {
    let now = 1_000_000;
    const limiter = createAuthRateLimitMiddleware({
      maxRequests: 2,
      windowMs: 60_000,
      nowFn: () => now,
    });
    const req = {
      method: 'POST',
      path: '/api/v1/auth/login',
      ip: '127.0.0.1',
    } as Request;

    // 2 request pertama lolos
    for (let i = 0; i < 2; i++) {
      const next = jest.fn() as NextFunction;
      const mock = createMockRes();
      limiter(req, mock.res, next);
      expect(next).toHaveBeenCalledTimes(1);
    }

    // Request ke-3 ditolak 429 dengan Retry-After
    now += 15_000;
    const blocked = createMockRes();
    const blockedNext = jest.fn() as NextFunction;
    limiter(req, blocked.res, blockedNext);
    expect(blockedNext).not.toHaveBeenCalled();
    expect(blocked.getStatus()).toBe(429);
    expect(blocked.headers['Retry-After']).toBe('45');
    expect(blocked.getBody()).toMatchObject({
      statusCode: 429,
      error: 'Too Many Requests',
    });

    // Setelah window berakhir, request kembali lolos
    now += 45_000;
    const afterReset = createMockRes();
    const afterResetNext = jest.fn() as NextFunction;
    limiter(req, afterReset.res, afterResetNext);
    expect(afterResetNext).toHaveBeenCalledTimes(1);
  });

  it('tidak membatasi endpoint non-auth', () => {
    const limiter = createAuthRateLimitMiddleware({
      maxRequests: 1,
      windowMs: 60_000,
    });
    const req = {
      method: 'GET',
      path: '/api/v1/health',
      ip: '127.0.0.1',
    } as Request;

    for (let i = 0; i < 5; i++) {
      const next = jest.fn() as NextFunction;
      const mock = createMockRes();
      limiter(req, mock.res, next);
      expect(next).toHaveBeenCalledTimes(1);
    }
  });
});
