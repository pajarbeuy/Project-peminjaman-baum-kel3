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
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { LoanRequestStatus } from '../common/enums/loan-request-status.enum';
import { Role } from '../common/enums/role.enum';
import { LoanRequestsController } from './loan-requests.controller';
import { LoanRequestsService } from './loan-requests.service';

class TestJwtAuthGuard implements CanActivate {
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
      sub: 'actor-1',
      email: 'tester@ukri.ac.id',
      role: roleHeader as Role,
      fakultasId: null,
      programId: null,
    };
    return true;
  }
}

describe('LoanRequestsController QA-2026-01 (HTTP contract)', () => {
  let app: INestApplication<App>;
  let service: {
    findTuFacultyRequests: jest.Mock;
    findBaumRequests: jest.Mock;
    decideByTu: jest.Mock;
    decideByBaum: jest.Mock;
    handover: jest.Mock;
    returnItems: jest.Mock;
    update: jest.Mock;
    getApprovalLetterPdf: jest.Mock;
    transition: jest.Mock;
  };

  beforeAll(async () => {
    service = {
      findTuFacultyRequests: jest.fn(),
      findBaumRequests: jest.fn(),
      decideByTu: jest.fn(),
      decideByBaum: jest.fn(),
      handover: jest.fn(),
      returnItems: jest.fn(),
      update: jest.fn(),
      getApprovalLetterPdf: jest.fn(),
      transition: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [LoanRequestsController],
      providers: [
        { provide: LoanRequestsService, useValue: service },
        RolesGuard,
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(TestJwtAuthGuard)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalGuards(new TestJwtAuthGuard());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('POST /api/v1/loan-requests/:id/approve menolak BAUM_STAFF, TU, KABIRO, dan MAHASISWA dengan 403', async () => {
    for (const role of [
      Role.BAUM_STAFF,
      Role.TU,
      Role.KABIRO,
      Role.MAHASISWA,
    ]) {
      await request(app.getHttpServer())
        .post('/api/v1/loan-requests/req-1/approve')
        .set('x-test-role', role)
        .expect(403);
    }
    expect(service.transition).not.toHaveBeenCalled();
  });

  it('POST /api/v1/loan-requests/:id/approve hanya mengizinkan KABAG_UMUM', async () => {
    service.transition.mockResolvedValue({
      id: 'req-1',
      status: 'DISETUJUI',
    });

    const res = await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/approve')
      .set('x-test-role', Role.KABAG_UMUM)
      .expect(201);

    expect(service.transition).toHaveBeenCalledWith(
      'req-1',
      'actor-1',
      Role.KABAG_UMUM,
      'approve',
    );
    expect(res.body).toEqual({ id: 'req-1', status: 'DISETUJUI' });
  });

  // ── CR-01: /approve hanya untuk KABAG_UMUM ──────────────────────────────────
  it('POST /api/v1/loan-requests/:id/approve menolak BAUM_STAFF, TU, KABIRO, dan MAHASISWA (403) dan mengizinkan KABAG_UMUM', async () => {
    for (const role of [
      Role.BAUM_STAFF,
      Role.TU,
      Role.KABIRO,
      Role.MAHASISWA,
    ]) {
      await request(app.getHttpServer())
        .post('/api/v1/loan-requests/req-1/approve')
        .set('x-test-role', role)
        .expect(403);
    }
    expect(service.transition).not.toHaveBeenCalled();

    service.transition.mockResolvedValueOnce({
      id: 'req-1',
      status: LoanRequestStatus.DISETUJUI,
    });
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/approve')
      .set('x-test-role', Role.KABAG_UMUM)
      .set('x-test-user-id', 'kabag-1')
      .expect(201);

    expect(service.transition).toHaveBeenCalledWith(
      'req-1',
      'actor-1',
      Role.KABAG_UMUM,
      'approve',
    );
  });

  // ── CR-27-01: GET /baum menerima query pagination dengan ValidationPipe ────
  it('GET /api/v1/loan-requests/baum menerima status, page, dan limit valid melalui ValidationPipe', async () => {
    service.findBaumRequests.mockResolvedValueOnce([]);

    const res = await request(app.getHttpServer())
      .get('/api/v1/loan-requests/baum?status=DIVERIFIKASI_TU&page=1&limit=10')
      .set('x-test-role', Role.BAUM_STAFF)
      .expect(200);

    expect(res.body).toEqual([]);
    expect(service.findBaumRequests).toHaveBeenCalledWith(
      LoanRequestStatus.DIVERIFIKASI_TU,
      1,
      10,
    );
  });

  it('GET /api/v1/loan-requests/baum menolak parameter pagination tidak valid atau query asing dengan 400', async () => {
    for (const invalidQuery of [
      '?page=0',
      '?limit=101',
      '?unexpectedParam=1',
    ]) {
      await request(app.getHttpServer())
        .get(`/api/v1/loan-requests/baum${invalidQuery}`)
        .set('x-test-role', Role.BAUM_STAFF)
        .expect(400);
    }
    expect(service.findBaumRequests).not.toHaveBeenCalled();
  });
});
