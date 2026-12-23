import {
  BadRequestException,
  CanActivate,
  ConflictException,
  ExecutionContext,
  ForbiddenException,
  INestApplication,
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { LoanRequestsController } from './loan-requests.controller';
import { LoanRequestsService } from './loan-requests.service';
import { Role } from '../common/enums/role.enum';
import { LoanRequestStatus } from '../common/enums/loan-request-status.enum';
import { TuDecision } from './dto/tu-decision.dto';
import { BaumDecision } from './dto/baum-decision.dto';
import { RolesGuard } from '../auth/guards/roles.guard';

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
      sub: req.headers['x-test-user-id'] ?? 'user-test-id',
      email: 'tester@ukri.ac.id',
      role: roleHeader as Role,
      fakultasId: 'fac-fiksi',
      programId: null,
    };
    return true;
  }
}

describe('LoanRequestsController (TU endpoints HTTP contract)', () => {
  let app: INestApplication<App>;
  let service: {
    findTuFacultyRequests: jest.Mock;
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

  it('returns 401 when unauthenticated on TU list and tu-decision endpoints', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/loan-requests/tu/faculty')
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/tu-decision')
      .send({ keputusan: TuDecision.SETUJU })
      .expect(401);
  });

  it.each([Role.MAHASISWA, Role.BAUM_STAFF, Role.KABAG_UMUM, Role.KABIRO])(
    'returns 403 for role %s on tu-decision',
    async (role) => {
      await request(app.getHttpServer())
        .post('/api/v1/loan-requests/req-1/tu-decision')
        .set('x-test-role', role)
        .send({ keputusan: TuDecision.SETUJU })
        .expect(403);

      expect(service.decideByTu).not.toHaveBeenCalled();
    },
  );

  it('returns 200 on GET /api/v1/loan-requests/tu/faculty for TU', async () => {
    const rows = [{ id: 'req-1', status: LoanRequestStatus.DIAJUKAN }];
    service.findTuFacultyRequests.mockResolvedValue(rows);

    await request(app.getHttpServer())
      .get('/api/v1/loan-requests/tu/faculty')
      .set('x-test-role', Role.TU)
      .set('x-test-user-id', 'tu-fiksi')
      .expect(200)
      .expect(rows);

    expect(service.findTuFacultyRequests).toHaveBeenCalledWith('tu-fiksi');
  });

  it('returns 400 for invalid keputusan, unknown fields, non-string alasan, or TOLAK without alasan', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/tu-decision')
      .set('x-test-role', Role.TU)
      .send({ keputusan: 'MAYBE' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/tu-decision')
      .set('x-test-role', Role.TU)
      .send({ keputusan: TuDecision.SETUJU, extraField: 'forbidden' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/tu-decision')
      .set('x-test-role', Role.TU)
      .send({ keputusan: TuDecision.TOLAK, alasan: 12345 })
      .expect(400);

    service.decideByTu.mockRejectedValueOnce(
      new BadRequestException('Alasan penolakan wajib diisi.'),
    );
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/tu-decision')
      .set('x-test-role', Role.TU)
      .send({ keputusan: TuDecision.TOLAK })
      .expect(400);
  });

  it('returns 201 for TU approving via tu-decision', async () => {
    const saved = { id: 'req-1', status: LoanRequestStatus.DIVERIFIKASI_TU };
    service.decideByTu.mockResolvedValue(saved);

    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/tu-decision')
      .set('x-test-role', Role.TU)
      .set('x-test-user-id', 'tu-fiksi')
      .send({ keputusan: TuDecision.SETUJU })
      .expect(201)
      .expect(saved);

    expect(service.decideByTu).toHaveBeenCalledWith(
      'req-1',
      'tu-fiksi',
      Role.TU,
      { keputusan: TuDecision.SETUJU },
    );
  });

  it('returns 201 and trims alasan for TU rejecting via tu-decision', async () => {
    const saved = {
      id: 'req-1',
      status: LoanRequestStatus.DITOLAK,
      rejectionReason: 'KTM buram',
    };
    service.decideByTu.mockResolvedValue(saved);

    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/tu-decision')
      .set('x-test-role', Role.TU)
      .set('x-test-user-id', 'tu-fiksi')
      .send({ keputusan: TuDecision.TOLAK, alasan: '  KTM buram  ' })
      .expect(201)
      .expect(saved);

    expect(service.decideByTu).toHaveBeenCalledWith(
      'req-1',
      'tu-fiksi',
      Role.TU,
      { keputusan: TuDecision.TOLAK, alasan: 'KTM buram' },
    );
  });

  it('propagates 403, 404, and 409 from service', async () => {
    service.decideByTu.mockRejectedValueOnce(
      new ForbiddenException('TU tidak dapat mengakses pengajuan dari fakultas lain.'),
    );
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-fti/tu-decision')
      .set('x-test-role', Role.TU)
      .send({ keputusan: TuDecision.SETUJU })
      .expect(403);

    service.decideByTu.mockRejectedValueOnce(
      new NotFoundException('Pengajuan tidak ditemukan.'),
    );
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/missing/tu-decision')
      .set('x-test-role', Role.TU)
      .send({ keputusan: TuDecision.SETUJU })
      .expect(404);

    service.decideByTu.mockRejectedValueOnce(
      new ConflictException('TU hanya dapat memeriksa pengajuan yang menunggu verifikasi.'),
    );
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-verified/tu-decision')
      .set('x-test-role', Role.TU)
      .send({ keputusan: TuDecision.SETUJU })
      .expect(409);
  });

  // ── BAUM decision endpoint HTTP contract (BR-04) ───────────────────────────
  it('returns 401 when unauthenticated on baum-decision', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/baum-decision')
      .send({ keputusan: BaumDecision.SETUJU })
      .expect(401);
  });

  it.each([Role.MAHASISWA, Role.TU, Role.BAUM_STAFF, Role.KABIRO])(
    'returns 403 for role %s on baum-decision (BR-04)',
    async (role) => {
      await request(app.getHttpServer())
        .post('/api/v1/loan-requests/req-1/baum-decision')
        .set('x-test-role', role)
        .send({ keputusan: BaumDecision.SETUJU })
        .expect(403);

      expect(service.decideByBaum).not.toHaveBeenCalled();
    },
  );

  it('returns 400 for invalid payload, unknown field, or empty alasan on baum-decision', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/baum-decision')
      .set('x-test-role', Role.KABAG_UMUM)
      .send({ keputusan: 'INVALID' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/baum-decision')
      .set('x-test-role', Role.KABAG_UMUM)
      .send({ keputusan: BaumDecision.SETUJU, extra: true })
      .expect(400);

    service.decideByBaum.mockRejectedValueOnce(
      new BadRequestException('Alasan penolakan wajib diisi.'),
    );
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/baum-decision')
      .set('x-test-role', Role.KABAG_UMUM)
      .send({ keputusan: BaumDecision.TOLAK })
      .expect(400);
  });

  it('returns 201 for KABAG_UMUM approving and rejecting (trimmed alasan) via baum-decision', async () => {
    const approved = { id: 'req-1', status: LoanRequestStatus.DISETUJUI };
    service.decideByBaum.mockResolvedValueOnce(approved);

    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/baum-decision')
      .set('x-test-role', Role.KABAG_UMUM)
      .set('x-test-user-id', 'kabag-1')
      .send({ keputusan: BaumDecision.SETUJU })
      .expect(201)
      .expect(approved);

    expect(service.decideByBaum).toHaveBeenCalledWith(
      'req-1',
      'kabag-1',
      Role.KABAG_UMUM,
      { keputusan: BaumDecision.SETUJU },
    );

    const rejected = {
      id: 'req-2',
      status: LoanRequestStatus.DITOLAK,
      rejectionReason: 'Stok habis',
    };
    service.decideByBaum.mockResolvedValueOnce(rejected);

    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-2/baum-decision')
      .set('x-test-role', Role.KABAG_UMUM)
      .set('x-test-user-id', 'kabag-1')
      .send({ keputusan: BaumDecision.TOLAK, alasan: '  Stok habis  ' })
      .expect(201)
      .expect(rejected);

    expect(service.decideByBaum).toHaveBeenCalledWith(
      'req-2',
      'kabag-1',
      Role.KABAG_UMUM,
      { keputusan: BaumDecision.TOLAK, alasan: 'Stok habis' },
    );
  });

  it('propagates 404 and 409 from decideByBaum', async () => {
    service.decideByBaum.mockRejectedValueOnce(
      new NotFoundException('Pengajuan tidak ditemukan.'),
    );
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/missing/baum-decision')
      .set('x-test-role', Role.KABAG_UMUM)
      .send({ keputusan: BaumDecision.SETUJU })
      .expect(404);

    service.decideByBaum.mockRejectedValueOnce(
      new ConflictException('Jadwal ruang bentrok.'),
    );
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-conflict/baum-decision')
      .set('x-test-role', Role.KABAG_UMUM)
      .send({ keputusan: BaumDecision.SETUJU })
      .expect(409);
  });

  // ── Handover & return HTTP contract (testing_rules.md #15, #16, #19) ───────
  it('returns 401 when unauthenticated on handover and return endpoints', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/handover')
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/return')
      .expect(401);
  });

  it.each([Role.MAHASISWA, Role.TU, Role.KABAG_UMUM, Role.KABIRO])(
    'returns 403 for role %s on handover and return endpoints',
    async (role) => {
      await request(app.getHttpServer())
        .post('/api/v1/loan-requests/req-1/handover')
        .set('x-test-role', role)
        .expect(403);
      await request(app.getHttpServer())
        .post('/api/v1/loan-requests/req-1/return')
        .set('x-test-role', role)
        .expect(403);

      expect(service.handover).not.toHaveBeenCalled();
      expect(service.returnItems).not.toHaveBeenCalled();
    },
  );

  it('returns 201 for BAUM_STAFF on handover and return and passes (id, user.sub)', async () => {
    const handedOver = { id: 'req-1', status: LoanRequestStatus.DIKELUARKAN };
    service.handover.mockResolvedValueOnce(handedOver);

    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/handover')
      .set('x-test-role', Role.BAUM_STAFF)
      .set('x-test-user-id', 'baum-1')
      .expect(201)
      .expect(handedOver);

    expect(service.handover).toHaveBeenCalledWith('req-1', 'baum-1');

    const returned = { id: 'req-1', status: LoanRequestStatus.SELESAI };
    service.returnItems.mockResolvedValueOnce(returned);

    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-1/return')
      .set('x-test-role', Role.BAUM_STAFF)
      .set('x-test-user-id', 'baum-1')
      .expect(201)
      .expect(returned);

    expect(service.returnItems).toHaveBeenCalledWith('req-1', 'baum-1');
  });

  it('propagates 404 and 409 from handover and return', async () => {
    service.handover.mockRejectedValueOnce(
      new NotFoundException('Barang tidak ditemukan.'),
    );
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-missing-item/handover')
      .set('x-test-role', Role.BAUM_STAFF)
      .expect(404);

    service.handover.mockRejectedValueOnce(
      new ConflictException('Status pengajuan tidak sesuai untuk operasi stok.'),
    );
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-bad-status/handover')
      .set('x-test-role', Role.BAUM_STAFF)
      .expect(409);

    service.returnItems.mockRejectedValueOnce(
      new ConflictException('Pergerakan stok ini sudah dicatat.'),
    );
    await request(app.getHttpServer())
      .post('/api/v1/loan-requests/req-dup-return/return')
      .set('x-test-role', Role.BAUM_STAFF)
      .expect(409);
  });

  // ── PATCH loan request HTTP contract (UAT 24–25 / FR-17, FR-18) ────────────
  it('returns 401 when unauthenticated on PATCH /api/v1/loan-requests/:id', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/loan-requests/req-1')
      .send({ keperluan: 'Perubahan' })
      .expect(401);
  });

  it.each([Role.TU, Role.BAUM_STAFF, Role.KABAG_UMUM, Role.KABIRO])(
    'returns 403 for non-MAHASISWA role %s on PATCH /api/v1/loan-requests/:id',
    async (role) => {
      await request(app.getHttpServer())
        .patch('/api/v1/loan-requests/req-1')
        .set('x-test-role', role)
        .send({ keperluan: 'Perubahan' })
        .expect(403);

      expect(service.update).not.toHaveBeenCalled();
    },
  );

  it('returns 400 for invalid PATCH payload (unknown field, empty items, jumlah < 1, invalid UUID)', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/loan-requests/req-1')
      .set('x-test-role', Role.MAHASISWA)
      .send({ status: LoanRequestStatus.DISETUJUI })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/loan-requests/req-1')
      .set('x-test-role', Role.MAHASISWA)
      .send({ items: [] })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/loan-requests/req-1')
      .set('x-test-role', Role.MAHASISWA)
      .send({
        items: [{ itemId: '550e8400-e29b-41d4-a716-446655440000', jumlah: 0 }],
      })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/loan-requests/req-1')
      .set('x-test-role', Role.MAHASISWA)
      .send({ roomId: 'bukan-uuid' })
      .expect(400);
  });

  it('UAT 24: returns 200 for MAHASISWA updating loan request while DIAJUKAN', async () => {
    const payload = {
      keperluan: 'Seminar diperbarui',
      items: [{ itemId: '550e8400-e29b-41d4-a716-446655440000', jumlah: 2 }],
    };
    const updated = {
      id: 'req-1',
      status: LoanRequestStatus.DIAJUKAN,
      keperluan: 'Seminar diperbarui',
      barang: payload.items,
    };
    service.update.mockResolvedValueOnce(updated);

    await request(app.getHttpServer())
      .patch('/api/v1/loan-requests/req-1')
      .set('x-test-role', Role.MAHASISWA)
      .set('x-test-user-id', 'stu-1')
      .send(payload)
      .expect(200)
      .expect(updated);

    expect(service.update).toHaveBeenCalledWith(
      'stu-1',
      Role.MAHASISWA,
      'req-1',
      payload,
    );
  });

  it('UAT 25: propagates 403, 404, and 409 from service on PATCH', async () => {
    service.update.mockRejectedValueOnce(
      new ForbiddenException('Bukan pemilik pengajuan.'),
    );
    await request(app.getHttpServer())
      .patch('/api/v1/loan-requests/req-other')
      .set('x-test-role', Role.MAHASISWA)
      .send({ keperluan: 'Ubah' })
      .expect(403);

    service.update.mockRejectedValueOnce(
      new NotFoundException('Pengajuan tidak ditemukan.'),
    );
    await request(app.getHttpServer())
      .patch('/api/v1/loan-requests/missing')
      .set('x-test-role', Role.MAHASISWA)
      .send({ keperluan: 'Ubah' })
      .expect(404);

    service.update.mockRejectedValueOnce(
      new ConflictException(
        'Pengajuan yang sudah diverifikasi TU tidak dapat diubah; silakan buat pengajuan baru.',
      ),
    );
    await request(app.getHttpServer())
      .patch('/api/v1/loan-requests/req-verified')
      .set('x-test-role', Role.MAHASISWA)
      .send({ keperluan: 'Ubah' })
      .expect(409);
  });

  // ── Approval letter PDF HTTP contract (UAT 33 / BR-10) ─────────────────────
  it('returns 401 when unauthenticated on GET /api/v1/loan-requests/:id/surat-pdf', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/loan-requests/req-1/surat-pdf')
      .expect(401);
  });

  it('streams PDF with application/pdf and attachment filename for authorized user', async () => {
    const pdfBuffer = Buffer.from('%PDF-1.4 sample-content');
    service.getApprovalLetterPdf.mockResolvedValueOnce({
      buffer: pdfBuffer,
      filename: 'surat-persetujuan-req-1.pdf',
    });

    const response = await request(app.getHttpServer())
      .get('/api/v1/loan-requests/req-1/surat-pdf')
      .set('x-test-role', Role.MAHASISWA)
      .set('x-test-user-id', 'stu-1')
      .expect(200);

    expect(response.headers['content-type']).toContain('application/pdf');
    expect(response.headers['content-disposition']).toContain(
      'surat-persetujuan-req-1.pdf',
    );
    expect(service.getApprovalLetterPdf).toHaveBeenCalledWith(
      'req-1',
      'stu-1',
      Role.MAHASISWA,
    );
  });

  it('propagates 403, 404, and 409 on GET /api/v1/loan-requests/:id/surat-pdf', async () => {
    service.getApprovalLetterPdf.mockRejectedValueOnce(
      new ForbiddenException('Tidak berwenang.'),
    );
    await request(app.getHttpServer())
      .get('/api/v1/loan-requests/req-other/surat-pdf')
      .set('x-test-role', Role.MAHASISWA)
      .expect(403);

    service.getApprovalLetterPdf.mockRejectedValueOnce(
      new NotFoundException('Pengajuan tidak ditemukan.'),
    );
    await request(app.getHttpServer())
      .get('/api/v1/loan-requests/missing/surat-pdf')
      .set('x-test-role', Role.BAUM_STAFF)
      .expect(404);

    service.getApprovalLetterPdf.mockRejectedValueOnce(
      new ConflictException('Belum disetujui.'),
    );
    await request(app.getHttpServer())
      .get('/api/v1/loan-requests/req-pending/surat-pdf')
      .set('x-test-role', Role.MAHASISWA)
      .expect(409);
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
      'kabag-1',
      Role.KABAG_UMUM,
      'approve',
    );
  });
});
