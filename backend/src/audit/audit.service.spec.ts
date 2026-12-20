import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AuditService } from './audit.service';
import { LoanRequestStatus } from '../common/enums/loan-request-status.enum';
import { Role } from '../common/enums/role.enum';

describe('AuditService (filtered status history)', () => {
  let service: AuditService;
  let historiesRepo: { createQueryBuilder: jest.Mock };
  let requestsRepo: { find: jest.Mock };
  let usersRepo: { find: jest.Mock; findOne: jest.Mock };
  let facultiesRepo: { findOne: jest.Mock };

  beforeEach(() => {
    historiesRepo = { createQueryBuilder: jest.fn() };
    requestsRepo = { find: jest.fn().mockResolvedValue([]) };
    usersRepo = { find: jest.fn().mockResolvedValue([]), findOne: jest.fn() };
    facultiesRepo = { findOne: jest.fn() };

    service = new AuditService(
      historiesRepo as never,
      requestsRepo as never,
      usersRepo as never,
      facultiesRepo as never,
    );
  });

  function mockQb(rows: object[], total = rows.length) {
    const qb = {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([rows, total]),
    };
    historiesRepo.createQueryBuilder.mockReturnValue(qb);
    return qb;
  }

  it('applies status, actor, loanRequest, date range filters, pagination, and hydrates actorName/pengajuan for BAUM roles', async () => {
    const row = {
      id: 'h-1',
      loanRequestId: '550e8400-e29b-41d4-a716-446655440001',
      fromStatus: LoanRequestStatus.DIVERIFIKASI_TU,
      toStatus: LoanRequestStatus.DISETUJUI,
      actorId: '550e8400-e29b-41d4-a716-446655440002',
      actorRole: Role.KABAG_UMUM,
      reason: null,
      createdAt: new Date('2026-12-10T08:00:00.000Z'),
    };
    const qb = mockQb([row], 25);
    usersRepo.find.mockResolvedValue([
      {
        id: '550e8400-e29b-41d4-a716-446655440002',
        namaLengkap: 'Kepala Bagian Umum UKRI',
      },
    ]);
    requestsRepo.find.mockResolvedValue([
      {
        id: '550e8400-e29b-41d4-a716-446655440001',
        status: LoanRequestStatus.DISETUJUI,
        tanggalMulai: '2026-12-20',
        durasiHari: 2,
        unitKerja: 'HIMA SI',
      },
    ]);

    const result = await service.findAll('baum-1', Role.BAUM_STAFF, {
      status: LoanRequestStatus.DISETUJUI,
      actorId: '550e8400-e29b-41d4-a716-446655440002',
      actorRole: Role.KABAG_UMUM,
      loanRequestId: '550e8400-e29b-41d4-a716-446655440001',
      dateFrom: '2026-12-01',
      dateTo: '2026-12-31',
      page: 2,
      limit: 10,
    });

    expect(qb.andWhere).toHaveBeenCalledWith('history.toStatus = :status', {
      status: LoanRequestStatus.DISETUJUI,
    });
    expect(qb.andWhere).toHaveBeenCalledWith('history.actorId = :actorId', {
      actorId: '550e8400-e29b-41d4-a716-446655440002',
    });
    expect(qb.andWhere).toHaveBeenCalledWith('history.actorRole = :actorRole', {
      actorRole: Role.KABAG_UMUM,
    });
    expect(qb.andWhere).toHaveBeenCalledWith(
      'history.loanRequestId = :loanRequestId',
      { loanRequestId: '550e8400-e29b-41d4-a716-446655440001' },
    );
    expect(qb.andWhere).toHaveBeenCalledWith('history.createdAt >= :dateFrom', {
      dateFrom: '2026-12-01 00:00:00',
    });
    expect(qb.andWhere).toHaveBeenCalledWith('history.createdAt <= :dateTo', {
      dateTo: '2026-12-31 23:59:59',
    });
    expect(qb.skip).toHaveBeenCalledWith(10);
    expect(qb.take).toHaveBeenCalledWith(10);
    expect(result.meta).toEqual({
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
    });
    expect(result.items[0].actorName).toBe('Kepala Bagian Umum UKRI');
    expect(result.items[0].pengajuan?.unitKerja).toBe('HIMA SI');
  });

  it('scopes TU audit logs strictly to TU faculty (BR-03), excludes DRAFT, and rejects invalid TU accounts', async () => {
    usersRepo.findOne.mockResolvedValueOnce({
      id: 'tu-bad',
      role: Role.TU,
      fakultasId: null,
      isActive: true,
    });
    await expect(
      service.findAll('tu-bad', Role.TU, {}),
    ).rejects.toBeInstanceOf(ForbiddenException);

    usersRepo.findOne.mockResolvedValueOnce({
      id: 'tu-fiksi',
      role: Role.TU,
      fakultasId: 'fac-fiksi',
      isActive: true,
    });
    facultiesRepo.findOne.mockResolvedValueOnce({ id: 'fac-fiksi' });
    const qb = mockQb([], 0);

    const result = await service.findAll('tu-fiksi', Role.TU, {});

    expect(qb.innerJoin).toHaveBeenCalledTimes(2);
    expect(qb.where).toHaveBeenCalledWith('student.fakultasId = :facultyId', {
      facultyId: 'fac-fiksi',
    });
    expect(qb.andWhere).toHaveBeenCalledWith('history.toStatus != :draftStatus', {
      draftStatus: LoanRequestStatus.DRAFT,
    });
    expect(result).toEqual({
      items: [],
      meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
  });

  it('forbids MAHASISWA from accessing audit logs', async () => {
    await expect(
      service.findAll('stu-1', Role.MAHASISWA, {}),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects reversed date range or invalid calendar dates', async () => {
    await expect(
      service.findAll('baum-1', Role.BAUM_STAFF, {
        dateFrom: '2026-12-31',
        dateTo: '2026-12-01',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.findAll('baum-1', Role.BAUM_STAFF, {
        dateFrom: '2026-02-31',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
