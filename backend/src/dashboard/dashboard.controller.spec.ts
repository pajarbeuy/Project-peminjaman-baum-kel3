import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  INestApplication,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { Role } from '../common/enums/role.enum';

class TestAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: {
        sub: string;
        email: string;
        role: Role;
        fakultasId: string | null;
        programId: string | null;
      };
    }>();
    const roleHeader = req.headers['x-test-role'];
    if (!roleHeader) {
      throw new UnauthorizedException('Belum terautentikasi.');
    }
    req.user = {
      sub: req.headers['x-test-user-id'] ?? 'actor-1',
      email: 'tester@ukri.ac.id',
      role: roleHeader as Role,
      fakultasId: null,
      programId: null,
    };
    return true;
  }
}

describe('DashboardController (HTTP contract)', () => {
  let app: INestApplication<App>;
  let service: { getDashboard: jest.Mock };

  beforeAll(async () => {
    service = { getDashboard: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      controllers: [DashboardController],
      providers: [{ provide: DashboardService, useValue: service }],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalGuards(new TestAuthGuard());
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 401 when unauthenticated on GET /api/v1/dashboard', async () => {
    await request(app.getHttpServer()).get('/api/v1/dashboard').expect(401);
  });

  it.each([
    Role.MAHASISWA,
    Role.TU,
    Role.BAUM_STAFF,
    Role.KABAG_UMUM,
    Role.KABIRO,
  ])(
    'returns 200 with Cache-Control, ETag, and generatedAt on GET /api/v1/dashboard for role %s',
    async (role) => {
      const payload = { role, ringkasanStatus: {} };
      service.getDashboard.mockResolvedValueOnce(payload);

      const response = await request(app.getHttpServer())
        .get('/api/v1/dashboard')
        .set('x-test-role', role)
        .set('x-test-user-id', `user-${role}`)
        .expect(200);

      expect(response.headers['cache-control']).toBe('private, no-cache');
      expect(response.headers['etag']).toMatch(/^"[a-f0-9]{32}"$/);
      expect(response.body).toEqual(
        expect.objectContaining({
          ...payload,
          generatedAt: expect.any(String),
        }),
      );
      expect(Number.isNaN(Date.parse(response.body.generatedAt))).toBe(false);
      expect(service.getDashboard).toHaveBeenCalledWith(`user-${role}`, role);
    },
  );

  it('returns 304 Not Modified when If-None-Match matches ETag, and 200 with new ETag when data changes', async () => {
    const initialData = {
      role: Role.BAUM_STAFF,
      ringkasanStatus: { DIKELUARKAN: 1 },
    };
    service.getDashboard.mockResolvedValueOnce(initialData);
    const first = await request(app.getHttpServer())
      .get('/api/v1/dashboard')
      .set('x-test-role', Role.BAUM_STAFF)
      .set('x-test-user-id', 'baum-1')
      .expect(200);
    const firstEtag = first.headers['etag'] as string;

    service.getDashboard.mockResolvedValueOnce(initialData);
    const notModified = await request(app.getHttpServer())
      .get('/api/v1/dashboard')
      .set('x-test-role', Role.BAUM_STAFF)
      .set('x-test-user-id', 'baum-1')
      .set('If-None-Match', firstEtag)
      .expect(304);
    expect(notModified.text).toBe('');

    const changedData = {
      role: Role.BAUM_STAFF,
      ringkasanStatus: { DIKELUARKAN: 2 },
    };
    service.getDashboard.mockResolvedValueOnce(changedData);
    const updated = await request(app.getHttpServer())
      .get('/api/v1/dashboard')
      .set('x-test-role', Role.BAUM_STAFF)
      .set('x-test-user-id', 'baum-1')
      .set('If-None-Match', `W/${firstEtag}`)
      .expect(200);
    expect(updated.headers['etag']).toMatch(/^"[a-f0-9]{32}"$/);
    expect(updated.headers['etag']).not.toBe(firstEtag);
    expect(updated.body.ringkasanStatus).toEqual({ DIKELUARKAN: 2 });
  });

  it('propagates 403 when TU account lacks valid faculty scope', async () => {
    service.getDashboard.mockRejectedValueOnce(
      new ForbiddenException(
        'Akun TU tidak memiliki cakupan fakultas yang valid.',
      ),
    );

    await request(app.getHttpServer())
      .get('/api/v1/dashboard')
      .set('x-test-role', Role.TU)
      .expect(403);
  });
});
