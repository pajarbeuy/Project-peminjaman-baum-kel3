import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role } from '../common/enums/role.enum';
import { LoanRequestStatus } from '../common/enums/loan-request-status.enum';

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
      sub: req.headers['x-test-user-id'] ?? 'staff-1',
      email: 'staff@ukri.ac.id',
      role: roleHeader as Role,
      fakultasId: null,
      programId: null,
    };
    return true;
  }
}

describe('AuditController (HTTP contract)', () => {
  let app: INestApplication<App>;
  let service: { findAll: jest.Mock };

  beforeAll(async () => {
    service = { findAll: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      controllers: [AuditController],
      providers: [{ provide: AuditService, useValue: service }, RolesGuard],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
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

  it('returns 401 when unauthenticated', async () => {
    await request(app.getHttpServer()).get('/api/v1/audit-logs').expect(401);
  });

  it('returns 403 for MAHASISWA', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('x-test-role', Role.MAHASISWA)
      .expect(403);
    expect(service.findAll).not.toHaveBeenCalled();
  });

  it('returns 400 for invalid filters or unknown query parameters', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/audit-logs?status=UNKNOWN')
      .set('x-test-role', Role.BAUM_STAFF)
      .expect(400);

    await request(app.getHttpServer())
      .get('/api/v1/audit-logs?actorId=bukan-uuid')
      .set('x-test-role', Role.BAUM_STAFF)
      .expect(400);

    await request(app.getHttpServer())
      .get('/api/v1/audit-logs?actorRole=ADMIN')
      .set('x-test-role', Role.BAUM_STAFF)
      .expect(400);

    await request(app.getHttpServer())
      .get('/api/v1/audit-logs?dateFrom=19-12-2026')
      .set('x-test-role', Role.BAUM_STAFF)
      .expect(400);

    await request(app.getHttpServer())
      .get('/api/v1/audit-logs?limit=500')
      .set('x-test-role', Role.BAUM_STAFF)
      .expect(400);

    await request(app.getHttpServer())
      .get('/api/v1/audit-logs?page=0')
      .set('x-test-role', Role.BAUM_STAFF)
      .expect(400);

    await request(app.getHttpServer())
      .get('/api/v1/audit-logs?extra=1')
      .set('x-test-role', Role.BAUM_STAFF)
      .expect(400);
  });

  it.each([Role.TU, Role.BAUM_STAFF, Role.KABAG_UMUM, Role.KABIRO])(
    'returns 200 with Cache-Control for %s and forwards transformed query DTO',
    async (role) => {
      const payload = {
        items: [],
        meta: { page: 2, limit: 15, total: 0, totalPages: 0 },
      };
      service.findAll.mockResolvedValueOnce(payload);

      const response = await request(app.getHttpServer())
        .get(
          '/api/v1/audit-logs?status=DISETUJUI&actorRole=KABAG_UMUM&dateFrom=2026-12-01&dateTo=2026-12-31&page=2&limit=15',
        )
        .set('x-test-role', role)
        .set('x-test-user-id', `user-${role}`)
        .expect(200)
        .expect(payload);

      expect(response.headers['cache-control']).toBe('private, no-cache');
      expect(service.findAll).toHaveBeenCalledWith(`user-${role}`, role, {
        status: LoanRequestStatus.DISETUJUI,
        actorRole: Role.KABAG_UMUM,
        dateFrom: '2026-12-01',
        dateTo: '2026-12-31',
        page: 2,
        limit: 15,
      });
    },
  );

  it('does not expose PATCH, PUT, or DELETE mutation endpoints on audit logs', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/audit-logs/log-1')
      .set('x-test-role', Role.BAUM_STAFF)
      .send({ reason: 'tamper' })
      .expect(404);

    await request(app.getHttpServer())
      .put('/api/v1/audit-logs/log-1')
      .set('x-test-role', Role.BAUM_STAFF)
      .send({ reason: 'tamper' })
      .expect(404);

    await request(app.getHttpServer())
      .delete('/api/v1/audit-logs/log-1')
      .set('x-test-role', Role.BAUM_STAFF)
      .expect(404);
  });
});
