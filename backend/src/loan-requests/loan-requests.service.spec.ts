import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { LoanRequestsService } from './loan-requests.service';
import { LoanRequestStatus } from '../common/enums/loan-request-status.enum';
import { LoanDocumentType } from '../common/enums/loan-document-type.enum';
import { Role } from '../common/enums/role.enum';
import { LoanRequest } from './entities/loan-request.entity';
import { LoanDocument } from './entities/loan-document.entity';
import { LoanRequestStatusHistory } from './entities/loan-request-status-history.entity';
import { User } from '../users/entities/user.entity';

describe('LoanRequestsService workflow, TU/BAUM visibility, and approval authority', () => {
  let service: LoanRequestsService;
  let requests: {
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
    manager: { transaction: jest.Mock };
  };
  let requestItemsRepo: { find: jest.Mock };
  let documentsRepo: { find: jest.Mock; findOne: jest.Mock };
  let itemsRepo: { find: jest.Mock };
  let roomsRepo: { find: jest.Mock };
  let labsRepo: { find: jest.Mock };
  let statusHistoriesRepo: { find: jest.Mock };
  let usersRepo: { find: jest.Mock; findOne: jest.Mock };
  let facultiesRepo: { find: jest.Mock; findOne: jest.Mock };
  let programsRepo: { find: jest.Mock };
  let requestRepository: { createQueryBuilder: jest.Mock; save: jest.Mock };
  let historyRepository: { create: jest.Mock; save: jest.Mock };
  let userRepository: { findOne: jest.Mock };
  let documentRepository: { find: jest.Mock };
  let manager: { getRepository: jest.Mock };

  beforeEach(() => {
    requestRepository = {
      createQueryBuilder: jest.fn(() => {
        const query = {
          where: jest.fn().mockReturnThis(),
          setLock: jest.fn().mockReturnThis(),
          getOne: jest.fn(),
        };
        return query;
      }),
      save: jest.fn(async (request) => request),
    };
    historyRepository = {
      create: jest.fn((history) => history),
      save: jest.fn(async (history) => history),
    };
    userRepository = { findOne: jest.fn() };
    documentRepository = { find: jest.fn() };
    manager = {
      getRepository: jest.fn((entity) => {
        if (entity === LoanRequest) return requestRepository;
        if (entity === LoanDocument) return documentRepository;
        if (entity === LoanRequestStatusHistory) return historyRepository;
        if (entity === User) return userRepository;
        throw new Error(`Unexpected repository: ${entity.name}`);
      }),
    };
    requests = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
      manager: {
        transaction: jest.fn(async (callback) => callback(manager)),
      },
    };
    requestItemsRepo = { find: jest.fn().mockResolvedValue([]) };
    documentsRepo = { find: jest.fn().mockResolvedValue([]), findOne: jest.fn() };
    itemsRepo = { find: jest.fn().mockResolvedValue([]) };
    roomsRepo = { find: jest.fn().mockResolvedValue([]) };
    labsRepo = { find: jest.fn().mockResolvedValue([]) };
    statusHistoriesRepo = { find: jest.fn().mockResolvedValue([]) };
    usersRepo = { find: jest.fn().mockResolvedValue([]), findOne: jest.fn() };
    facultiesRepo = { find: jest.fn().mockResolvedValue([]), findOne: jest.fn() };
    programsRepo = { find: jest.fn().mockResolvedValue([]) };

    service = new LoanRequestsService(
      requests as never,
      requestItemsRepo as never,
      documentsRepo as never,
      {} as never,
      itemsRepo as never,
      roomsRepo as never,
      labsRepo as never,
      statusHistoriesRepo as never,
      usersRepo as never,
      facultiesRepo as never,
      programsRepo as never,
    );
  });

  function mockLockedRequest(request: object) {
    requestRepository.createQueryBuilder.mockImplementation(() => ({
      where: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(request),
    }));
  }

  function mockListQuery(rows: object[]) {
    const qb = {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue(rows),
    };
    requests.createQueryBuilder.mockReturnValue(qb);
    return qb;
  }

  const completeDocs = [
    {
      id: 'doc-1',
      loanRequestId: 'req-1',
      jenis: LoanDocumentType.SURAT_BIDANG_3,
      namaAsli: 'surat.pdf',
      mimeType: 'application/pdf',
      ukuran: 1024,
      storagePath: 'storage/private/documents/doc-1',
      createdAt: new Date(),
    },
    {
      id: 'doc-2',
      loanRequestId: 'req-1',
      jenis: LoanDocumentType.BIODATA_ORMAWA,
      namaAsli: 'biodata.pdf',
      mimeType: 'application/pdf',
      ukuran: 1024,
      storagePath: 'storage/private/documents/doc-2',
      createdAt: new Date(),
    },
    {
      id: 'doc-3',
      loanRequestId: 'req-1',
      jenis: LoanDocumentType.KTM,
      namaAsli: 'ktm.jpg',
      mimeType: 'image/jpeg',
      ukuran: 2048,
      storagePath: 'storage/private/documents/doc-3',
      createdAt: new Date(),
    },
  ];

  // ── Approval & Rejection authority ─────────────────────────────────────────
  it('allows KABAG_UMUM to approve a processed request', async () => {
    const request = {
      id: 'request-id',
      status: LoanRequestStatus.DIPROSES_BAUM,
      rejectionReason: null,
    };
    mockLockedRequest(request);

    const result = await service.transition(
      request.id,
      'actor-id',
      Role.KABAG_UMUM,
      'approve',
    );

    expect(result.status).toBe(LoanRequestStatus.DISETUJUI);
    expect(requestRepository.save).toHaveBeenCalledWith(request);
    expect(historyRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        fromStatus: LoanRequestStatus.DIPROSES_BAUM,
        toStatus: LoanRequestStatus.DISETUJUI,
        actorRole: Role.KABAG_UMUM,
      }),
    );
  });

  it.each([Role.BAUM_STAFF, Role.KABAG_UMUM])(
    'allows %s to reject with a reason',
    async (role) => {
      const request = {
        id: 'request-id',
        status: LoanRequestStatus.DIPROSES_BAUM,
        rejectionReason: null,
      };
      mockLockedRequest(request);

      const result = await service.transition(
        request.id,
        'actor-id',
        role,
        'reject',
        ' Dokumen belum sesuai. ',
      );

      expect(result.status).toBe(LoanRequestStatus.DITOLAK);
      expect(result.rejectionReason).toBe('Dokumen belum sesuai.');
      expect(historyRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: 'Dokumen belum sesuai.',
        }),
      );
    },
  );

  it.each([Role.TU, Role.BAUM_STAFF, Role.KABIRO, Role.MAHASISWA])(
    'does not allow %s (non-KABAG_UMUM) to approve',
    async (role) => {
      const request = {
        id: 'request-id',
        status: LoanRequestStatus.DIPROSES_BAUM,
        rejectionReason: null,
      };
      mockLockedRequest(request);

      await expect(
        service.transition(request.id, 'actor-id', role, 'approve'),
      ).rejects.toBeInstanceOf(ConflictException);
    },
  );

  it('requires a reason when BAUM rejects', async () => {
    const request = {
      id: 'request-id',
      status: LoanRequestStatus.DIPROSES_BAUM,
      rejectionReason: null,
    };
    mockLockedRequest(request);

    await expect(
      service.transition(request.id, 'actor-id', Role.BAUM_STAFF, 'reject'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('prevents BAUM from rejecting a request before TU verification or after completion', async () => {
    for (const status of [
      LoanRequestStatus.DRAFT,
      LoanRequestStatus.DIAJUKAN,
      LoanRequestStatus.DISETUJUI,
      LoanRequestStatus.SELESAI,
    ]) {
      mockLockedRequest({ id: 'req-1', status, rejectionReason: null });
      await expect(
        service.transition('req-1', 'baum-1', Role.BAUM_STAFF, 'reject', 'Alasan'),
      ).rejects.toBeInstanceOf(ConflictException);
    }
  });

  it('allows BAUM to reject a TU-verified request with a reason', async () => {
    const request = {
      id: 'req-1',
      status: LoanRequestStatus.DIVERIFIKASI_TU,
      rejectionReason: null,
    };
    mockLockedRequest(request);

    const result = await service.transition(
      'req-1',
      'baum-1',
      Role.BAUM_STAFF,
      'reject',
      'Jadwal bentrok operasional.',
    );

    expect(result.status).toBe(LoanRequestStatus.DITOLAK);
    expect(result.rejectionReason).toBe('Jadwal bentrok operasional.');
  });

  it('prevents Kabag Umum from rejecting a request not yet processed by BAUM', async () => {
    mockLockedRequest({
      id: 'req-1',
      status: LoanRequestStatus.DIVERIFIKASI_TU,
      rejectionReason: null,
    });
    await expect(
      service.transition('req-1', 'kabag-1', Role.KABAG_UMUM, 'reject', 'Alasan'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('forbids Kabiro from rejecting requests', async () => {
    mockLockedRequest({
      id: 'req-1',
      status: LoanRequestStatus.DIPROSES_BAUM,
      rejectionReason: null,
    });
    await expect(
      service.transition('req-1', 'kabiro-1', Role.KABIRO, 'reject', 'Alasan'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  // ── Student submit routing validation ──────────────────────────────────────
  it('submits a draft to DIAJUKAN when student profile, faculty, and docs are valid', async () => {
    const draft = {
      id: 'req-1',
      userId: 'stu-1',
      status: LoanRequestStatus.DRAFT,
    };
    requests.findOne.mockResolvedValue(draft);
    usersRepo.findOne.mockResolvedValue({
      id: 'stu-1',
      role: Role.MAHASISWA,
      isActive: true,
      namaLengkap: 'Mahasiswa SI',
      nim: '2024001',
      fakultasId: 'fac-fiksi',
    });
    facultiesRepo.findOne.mockResolvedValue({ id: 'fac-fiksi', nama: 'Fakultas Fiksi' });
    documentsRepo.find.mockResolvedValue(completeDocs);
    mockLockedRequest({ ...draft });

    const saved = await service.submit('stu-1', 'req-1', Role.MAHASISWA);

    expect(saved.status).toBe(LoanRequestStatus.DIAJUKAN);
    expect(historyRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        loanRequestId: 'req-1',
        fromStatus: LoanRequestStatus.DRAFT,
        toStatus: LoanRequestStatus.DIAJUKAN,
        actorId: 'stu-1',
        actorRole: Role.MAHASISWA,
      }),
    );
  });

  it('rejects submit when student faculty is unregistered', async () => {
    requests.findOne.mockResolvedValue({
      id: 'req-1',
      userId: 'stu-1',
      status: LoanRequestStatus.DRAFT,
    });
    usersRepo.findOne.mockResolvedValue({
      id: 'stu-1',
      role: Role.MAHASISWA,
      isActive: true,
      namaLengkap: 'Mahasiswa SI',
      nim: '2024001',
      fakultasId: 'fac-missing',
    });
    facultiesRepo.findOne.mockResolvedValue(null);

    await expect(
      service.submit('stu-1', 'req-1', Role.MAHASISWA),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  // ── TU visibility, report hydration & verification ─────────────────────────
  it('returns enriched TU faculty reports with room, faculty, program, items, and documents', async () => {
    usersRepo.findOne.mockResolvedValue({
      id: 'tu-fiksi',
      role: Role.TU,
      fakultasId: 'fac-fiksi',
      isActive: true,
    });
    facultiesRepo.findOne.mockResolvedValue({ id: 'fac-fiksi', nama: 'Fakultas Fiksi' });
    const req = {
      id: 'req-1',
      userId: 'stu-1',
      roomId: 'room-1',
      labId: null,
      status: LoanRequestStatus.DIAJUKAN,
      tanggalMulai: '2026-12-30',
      durasiHari: 2,
    };
    mockListQuery([req]);
    documentsRepo.find.mockResolvedValue(completeDocs);
    usersRepo.find.mockResolvedValue([
      {
        id: 'stu-1',
        email: 'si@ukri.ac.id',
        namaLengkap: 'Mahasiswa SI',
        role: Role.MAHASISWA,
        nim: '2024001',
        fakultasId: 'fac-fiksi',
        programId: 'prog-si',
        isActive: true,
      },
    ]);
    requestItemsRepo.find.mockResolvedValue([{ loanRequestId: 'req-1', itemId: 'item-1', jumlah: 2 }]);
    itemsRepo.find.mockResolvedValue([{ id: 'item-1', kode: 'BRG-1', nama: 'Proyektor', kategori: 'Elektronik' }]);
    roomsRepo.find.mockResolvedValue([{ id: 'room-1', kode: '6.1', lantai: 6, nomor: 1 }]);
    facultiesRepo.find.mockResolvedValue([{ id: 'fac-fiksi', nama: 'Fakultas Fiksi' }]);
    programsRepo.find.mockResolvedValue([{ id: 'prog-si', nama: 'Sistem Informasi' }]);

    const result = await service.findTuFacultyRequests('tu-fiksi');

    expect(result).toHaveLength(1);
    expect(result[0].peminjam?.namaFakultas).toBe('Fakultas Fiksi');
    expect(result[0].peminjam?.namaProgram).toBe('Sistem Informasi');
    expect(result[0].ruang).toEqual({ id: 'room-1', kode: '6.1', lantai: 6, nomor: 1 });
    expect(result[0].laboratorium).toBeNull();
    expect(result[0].barang).toEqual([
      { itemId: 'item-1', nama: 'Proyektor', kode: 'BRG-1', kategori: 'Elektronik', jumlah: 2 },
    ]);
    expect(result[0].dokumen[0]).not.toHaveProperty('storagePath');
    expect(result[0].kelengkapanBerkas).toEqual({
      suratBidang3: true,
      biodata: true,
      ktm: true,
    });
  });

  it('allows TU to verify a complete same-faculty request and forward it to BAUM', async () => {
    const req = {
      id: 'req-1',
      userId: 'stu-1',
      status: LoanRequestStatus.DIAJUKAN,
      rejectionReason: null,
    };
    mockLockedRequest(req);
    userRepository.findOne
      .mockResolvedValueOnce({
        id: 'tu-fiksi',
        role: Role.TU,
        fakultasId: 'fac-fiksi',
        isActive: true,
      })
      .mockResolvedValueOnce({
        id: 'stu-1',
        role: Role.MAHASISWA,
        fakultasId: 'fac-fiksi',
        nim: '2024001',
        namaLengkap: 'Mahasiswa SI',
        email: 'si@ukri.ac.id',
        programId: 'prog-si',
        isActive: true,
      });
    facultiesRepo.findOne.mockResolvedValue({ id: 'fac-fiksi', nama: 'Fakultas Fiksi' });
    documentRepository.find.mockResolvedValue(completeDocs);

    const saved = await service.transition('req-1', 'tu-fiksi', Role.TU, 'verify');

    expect(saved.status).toBe(LoanRequestStatus.DIVERIFIKASI_TU);
    expect(historyRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        fromStatus: LoanRequestStatus.DIAJUKAN,
        toStatus: LoanRequestStatus.DIVERIFIKASI_TU,
        actorId: 'tu-fiksi',
        actorRole: Role.TU,
      }),
    );
  });

  it('forbids TU from viewing a draft or another faculty request report', async () => {
    requests.findOne.mockResolvedValue({
      id: 'req-1',
      userId: 'stu-1',
      status: LoanRequestStatus.DRAFT,
    });
    usersRepo.findOne
      .mockResolvedValueOnce({
        id: 'tu-fiksi',
        role: Role.TU,
        fakultasId: 'fac-fiksi',
        isActive: true,
      })
      .mockResolvedValueOnce({
        id: 'stu-1',
        role: Role.MAHASISWA,
        fakultasId: 'fac-fiksi',
        nim: '2024001',
        namaLengkap: 'Mahasiswa SI',
        isActive: true,
      });
    facultiesRepo.findOne.mockResolvedValue({ id: 'fac-fiksi', nama: 'Fakultas Fiksi' });

    await expect(
      service.findTuFacultyRequestById('req-1', 'tu-fiksi'),
    ).rejects.toBeInstanceOf(ForbiddenException);

    requests.findOne.mockResolvedValue({
      id: 'req-2',
      userId: 'stu-fti',
      status: LoanRequestStatus.DIAJUKAN,
    });
    usersRepo.findOne
      .mockResolvedValueOnce({
        id: 'tu-fiksi',
        role: Role.TU,
        fakultasId: 'fac-fiksi',
        isActive: true,
      })
      .mockResolvedValueOnce({
        id: 'stu-fti',
        role: Role.MAHASISWA,
        fakultasId: 'fac-fti',
        nim: '2024002',
        namaLengkap: 'Mahasiswa FTI',
        isActive: true,
      });

    await expect(
      service.findTuFacultyRequestById('req-2', 'tu-fiksi'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  // ── BAUM queue & report scope ──────────────────────────────────────────────
  it('filters BAUM list query to TU-verified statuses and rejects invalid status filter', async () => {
    const qb = mockListQuery([]);
    await service.findBaumRequests();
    expect(qb.where).toHaveBeenCalledWith(
      expect.stringContaining('request.status IN (:...baumStatuses)'),
      expect.objectContaining({
        baumStatuses: expect.arrayContaining([
          LoanRequestStatus.DIVERIFIKASI_TU,
          LoanRequestStatus.DIPROSES_BAUM,
        ]),
      }),
    );

    await expect(
      service.findBaumRequests(LoanRequestStatus.DIAJUKAN),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.findBaumRequests(LoanRequestStatus.DRAFT),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('prevents BAUM from reading requests not yet verified by TU', async () => {
    requests.findOne.mockResolvedValue({
      id: 'req-1',
      status: LoanRequestStatus.DIAJUKAN,
    });
    await expect(service.findBaumRequestById('req-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    requests.findOne.mockResolvedValue({
      id: 'req-2',
      status: LoanRequestStatus.DITOLAK,
    });
    statusHistoriesRepo.find.mockResolvedValue([
      {
        loanRequestId: 'req-2',
        fromStatus: LoanRequestStatus.DIAJUKAN,
        toStatus: LoanRequestStatus.DITOLAK,
        actorRole: Role.TU,
      },
    ]);
    await expect(service.findBaumRequestById('req-2')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('allows BAUM to read a TU-verified request report with status history', async () => {
    requests.findOne.mockResolvedValue({
      id: 'req-1',
      userId: 'stu-1',
      roomId: null,
      labId: 'lab-1',
      status: LoanRequestStatus.DIVERIFIKASI_TU,
    });
    usersRepo.find
      .mockResolvedValueOnce([
        {
          id: 'stu-1',
          email: 'si@ukri.ac.id',
          namaLengkap: 'Mahasiswa SI',
          role: Role.MAHASISWA,
          nim: '2024001',
          fakultasId: 'fac-fiksi',
          programId: 'prog-si',
          isActive: true,
        },
      ])
      .mockResolvedValueOnce([{ id: 'tu-fiksi', namaLengkap: 'Staf TU Fakultas Fiksi' }]);
    labsRepo.find.mockResolvedValue([{ id: 'lab-1', kode: 'LAB-1', nama: 'Lab SI', pengelola: 'FIKSI' }]);
    facultiesRepo.find.mockResolvedValue([{ id: 'fac-fiksi', nama: 'Fakultas Fiksi' }]);
    programsRepo.find.mockResolvedValue([{ id: 'prog-si', nama: 'Sistem Informasi' }]);
    documentsRepo.find.mockResolvedValue(completeDocs);
    statusHistoriesRepo.find.mockResolvedValue([
      {
        id: 'h-1',
        loanRequestId: 'req-1',
        fromStatus: LoanRequestStatus.DIAJUKAN,
        toStatus: LoanRequestStatus.DIVERIFIKASI_TU,
        actorId: 'tu-fiksi',
        actorRole: Role.TU,
        reason: null,
        createdAt: new Date(),
      },
    ]);

    const report = await service.findBaumRequestById('req-1');

    expect(report.status).toBe(LoanRequestStatus.DIVERIFIKASI_TU);
    expect(report.laboratorium).toEqual({
      id: 'lab-1',
      kode: 'LAB-1',
      nama: 'Lab SI',
      pengelola: 'FIKSI',
    });
    expect(report.riwayatStatus).toHaveLength(1);
    expect((report.riwayatStatus[0] as { actorName?: string }).actorName).toBe(
      'Staf TU Fakultas Fiksi',
    );
  });

  it('throws NotFoundException when TU or BAUM asks for a missing request', async () => {
    requests.findOne.mockResolvedValue(null);
    await expect(
      service.findTuFacultyRequestById('missing', 'tu-fiksi'),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.findBaumRequestById('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
