import { unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { LoanRequestsService } from './loan-requests.service';
import { TuDecision } from './dto/tu-decision.dto';
import { BaumDecision } from './dto/baum-decision.dto';
import { LoanRequestStatus } from '../common/enums/loan-request-status.enum';
import { LoanDocumentType } from '../common/enums/loan-document-type.enum';
import { Role } from '../common/enums/role.enum';
import { LoanRequest } from './entities/loan-request.entity';
import { LoanRequestItem } from './entities/loan-request-item.entity';
import { LoanDocument } from './entities/loan-document.entity';
import { LoanRequestStatusHistory } from './entities/loan-request-status-history.entity';
import { User } from '../users/entities/user.entity';
import { Room } from '../rooms/entities/room.entity';
import { Lab } from '../labs/entities/lab.entity';
import { Item } from '../items/entities/item.entity';
import { StockMovement } from '../stock/entities/stock-movement.entity';
import { StockMovementType } from '../common/enums/stock-movement-type.enum';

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
  let requestItemRepository: {
    find: jest.Mock;
    delete: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let historyRepository: { create: jest.Mock; save: jest.Mock };
  let userRepository: { findOne: jest.Mock };
  let documentRepository: {
    find: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let roomRepository: { findOne: jest.Mock };
  let labRepository: { findOne: jest.Mock };
  let itemRepository: { createQueryBuilder: jest.Mock; save: jest.Mock };
  let stockMovementRepository: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let notificationsService: {
    notifyKabiroDecision: jest.Mock;
    notifyStatusChange: jest.Mock;
    findSummaryByLoanRequest: jest.Mock;
  };
  let approvalLetterPdfService: {
    generateAndSave: jest.Mock;
    readExisting: jest.Mock;
  };
  let manager: { getRepository: jest.Mock };

  beforeEach(() => {
    requestRepository = {
      createQueryBuilder: jest.fn(() => {
        const query = {
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          setLock: jest.fn().mockReturnThis(),
          getOne: jest.fn(),
        };
        return query;
      }),
      save: jest.fn(async (request) => request),
    };
    requestItemRepository = {
      find: jest.fn().mockResolvedValue([]),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      create: jest.fn((detail) => detail),
      save: jest.fn(async (details) => details),
      createQueryBuilder: jest.fn(() => ({
        innerJoin: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
      })),
    };
    historyRepository = {
      create: jest.fn((history) => history),
      save: jest.fn(async (history) => history),
    };
    userRepository = { findOne: jest.fn() };
    documentRepository = {
      find: jest.fn(),
      create: jest.fn((doc) => doc),
      save: jest.fn(async (doc) => ({ id: 'doc-saved-1', ...doc })),
    };
    roomRepository = { findOne: jest.fn() };
    labRepository = { findOne: jest.fn() };
    itemRepository = {
      createQueryBuilder: jest.fn(() => ({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        setLock: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]),
        getOne: jest.fn().mockResolvedValue(null),
      })),
      save: jest.fn(async (item) => item),
    };
    stockMovementRepository = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((movement) => movement),
      save: jest.fn(async (movement) => movement),
    };
    notificationsService = {
      notifyKabiroDecision: jest.fn().mockResolvedValue([]),
      notifyStatusChange: jest.fn().mockResolvedValue([]),
      findSummaryByLoanRequest: jest.fn().mockResolvedValue([]),
    };
    approvalLetterPdfService = {
      generateAndSave: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.4 mock')),
      readExisting: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.4 mock')),
    };
    manager = {
      getRepository: jest.fn((entity) => {
        if (entity === LoanRequest) return requestRepository;
        if (entity === LoanRequestItem) return requestItemRepository;
        if (entity === LoanDocument) return documentRepository;
        if (entity === LoanRequestStatusHistory) return historyRepository;
        if (entity === User) return userRepository;
        if (entity === Room) return roomRepository;
        if (entity === Lab) return labRepository;
        if (entity === Item) return itemRepository;
        if (entity === StockMovement) return stockMovementRepository;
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
      notificationsService as never,
      approvalLetterPdfService as never,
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
  it('allows KABAG_UMUM to approve a processed request with availability validation (CR-01)', async () => {
    const request = {
      id: 'request-id',
      status: LoanRequestStatus.DIPROSES_BAUM,
      tanggalMulai: '2026-12-30',
      durasiHari: 1,
      roomId: 'room-1',
      labId: null,
      rejectionReason: null,
    };
    const lockQb = {
      where: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(request),
    };
    const conflictQb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    };
    requestRepository.createQueryBuilder
      .mockImplementationOnce(() => lockQb)
      .mockImplementationOnce(() => conflictQb);
    roomRepository.findOne.mockResolvedValue({ id: 'room-1', isActive: true });
    requestItemRepository.find.mockResolvedValue([
      { loanRequestId: 'request-id', itemId: 'item-1', jumlah: 1 },
    ]);
    itemRepository.createQueryBuilder.mockImplementationOnce(() => ({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        { id: 'item-1', nama: 'Proyektor', totalStok: 5, jumlahDipinjam: 0 },
      ]),
    }));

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
      const lockQb = {
      where: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(request),
    };
    const conflictQb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    };
    requestRepository.createQueryBuilder
      .mockImplementationOnce(() => lockQb)
      .mockImplementationOnce(() => conflictQb);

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
    'does not allow %s (non-KABAG_UMUM) to approve (CR-01)',
    async (role) => {
      const request = {
        id: 'request-id',
        status: LoanRequestStatus.DIPROSES_BAUM,
        rejectionReason: null,
      };
      const lockQb = {
        where: jest.fn().mockReturnThis(),
        setLock: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(request),
      };
      const conflictQb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(null),
      };
      requestRepository.createQueryBuilder
        .mockImplementationOnce(() => lockQb)
        .mockImplementationOnce(() => conflictQb);

      await expect(
        service.transition(request.id, 'actor-id', role, 'approve'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    },
  );

  it('rejects transition approve when schedule conflicts or stock is insufficient (CR-01)', async () => {
    const request = {
      id: 'request-id',
      status: LoanRequestStatus.DIPROSES_BAUM,
      tanggalMulai: '2026-12-30',
      durasiHari: 1,
      roomId: 'room-1',
      labId: null,
      rejectionReason: null,
    };
    const lockQb = {
      where: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(request),
    };
    const conflictQb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue({ id: 'other-req' }),
    };
    requestRepository.createQueryBuilder
      .mockImplementationOnce(() => lockQb)
      .mockImplementationOnce(() => conflictQb);
    roomRepository.findOne.mockResolvedValue({ id: 'room-1', isActive: true });

    await expect(
      service.transition(request.id, 'kabag-1', Role.KABAG_UMUM, 'approve'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('requires a reason when BAUM rejects', async () => {
    const request = {
      id: 'request-id',
      status: LoanRequestStatus.DIPROSES_BAUM,
      rejectionReason: null,
    };
    const lockQb = {
      where: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(request),
    };
    const conflictQb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    };
    requestRepository.createQueryBuilder
      .mockImplementationOnce(() => lockQb)
      .mockImplementationOnce(() => conflictQb);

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
    const lockQb = {
      where: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(request),
    };
    const conflictQb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    };
    requestRepository.createQueryBuilder
      .mockImplementationOnce(() => lockQb)
      .mockImplementationOnce(() => conflictQb);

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

  // ── TU decision endpoint (SETUJU / TOLAK) ──────────────────────────────────
  it('allows TU from same faculty to approve via decideByTu when documents are complete', async () => {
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
    facultiesRepo.findOne.mockResolvedValue({
      id: 'fac-fiksi',
      nama: 'Fakultas Fiksi',
    });
    documentRepository.find.mockResolvedValue(completeDocs);

    const saved = await service.decideByTu('req-1', 'tu-fiksi', Role.TU, {
      keputusan: TuDecision.SETUJU,
    });

    expect(saved.status).toBe(LoanRequestStatus.DIVERIFIKASI_TU);
    expect(historyRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        fromStatus: LoanRequestStatus.DIAJUKAN,
        toStatus: LoanRequestStatus.DIVERIFIKASI_TU,
        actorId: 'tu-fiksi',
        actorRole: Role.TU,
        reason: null,
      }),
    );
  });

  it('allows TU from same faculty to reject via decideByTu with trimmed reason', async () => {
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
    facultiesRepo.findOne.mockResolvedValue({
      id: 'fac-fiksi',
      nama: 'Fakultas Fiksi',
    });

    const saved = await service.decideByTu('req-1', 'tu-fiksi', Role.TU, {
      keputusan: TuDecision.TOLAK,
      alasan: '  KTM belum terbaca jelas.  ',
    });

    expect(saved.status).toBe(LoanRequestStatus.DITOLAK);
    expect(saved.rejectionReason).toBe('KTM belum terbaca jelas.');
    expect(historyRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        fromStatus: LoanRequestStatus.DIAJUKAN,
        toStatus: LoanRequestStatus.DITOLAK,
        actorId: 'tu-fiksi',
        actorRole: Role.TU,
        reason: 'KTM belum terbaca jelas.',
      }),
    );
  });

  it.each([undefined, '', '   '])(
    'rejects decideByTu with TOLAK when alasan is %j',
    async (alasan) => {
      await expect(
        service.decideByTu('req-1', 'tu-fiksi', Role.TU, {
          keputusan: TuDecision.TOLAK,
          alasan,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it.each([Role.BAUM_STAFF, Role.MAHASISWA])(
    'forbids %s from calling decideByTu',
    async (role) => {
      await expect(
        service.decideByTu('req-1', 'actor-1', role, {
          keputusan: TuDecision.SETUJU,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    },
  );

  it.each([
    { keputusan: TuDecision.SETUJU },
    { keputusan: TuDecision.TOLAK, alasan: 'Alasan penolakan.' },
  ])(
    'forbids TU from deciding a request from another faculty (BR-03): %o',
    async (dto) => {
      mockLockedRequest({
        id: 'req-fti',
        userId: 'stu-fti',
        status: LoanRequestStatus.DIAJUKAN,
        rejectionReason: null,
      });
      userRepository.findOne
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
      facultiesRepo.findOne.mockResolvedValue({
        id: 'fac-fiksi',
        nama: 'Fakultas Fiksi',
      });

      await expect(
        service.decideByTu('req-fti', 'tu-fiksi', Role.TU, dto),
      ).rejects.toBeInstanceOf(ForbiddenException);
    },
  );

  it.each([LoanRequestStatus.DRAFT, LoanRequestStatus.DIVERIFIKASI_TU])(
    'rejects decideByTu with ConflictException when status is %s',
    async (status) => {
      mockLockedRequest({
        id: 'req-1',
        userId: 'stu-1',
        status,
        rejectionReason: null,
      });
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
          isActive: true,
        });
      facultiesRepo.findOne.mockResolvedValue({
        id: 'fac-fiksi',
        nama: 'Fakultas Fiksi',
      });

      await expect(
        service.decideByTu('req-1', 'tu-fiksi', Role.TU, {
          keputusan: TuDecision.SETUJU,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    },
  );

  it('throws NotFoundException in decideByTu when request does not exist', async () => {
    mockLockedRequest(null as unknown as object);
    await expect(
      service.decideByTu('missing', 'tu-fiksi', Role.TU, {
        keputusan: TuDecision.SETUJU,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  // ── BAUM decision endpoint (BR-04 + Kabiro notification) ───────────────────
  function mockDecisionRequest(
    request: object | null,
    conflict: object | null = null,
  ) {
    requestRepository.createQueryBuilder.mockImplementation((alias: string) => ({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(alias === 'other' ? conflict : request),
    }));
  }

  it('allows KABAG_UMUM to approve via decideByBaum, keeps physical stock unchanged, and notifies Kabiro', async () => {
    const req = {
      id: 'req-1',
      status: LoanRequestStatus.DIPROSES_BAUM,
      roomId: 'room-1',
      labId: null,
      tanggalMulai: '2026-12-30',
      durasiHari: 2,
      unitKerja: 'HIMA SI',
      rejectionReason: null,
    };
    const item = {
      id: 'item-1',
      nama: 'Proyektor',
      totalStok: 5,
      jumlahDipinjam: 1,
      isActive: true,
    };
    mockDecisionRequest(req, null);
    roomRepository.findOne.mockResolvedValue({ id: 'room-1', isActive: true });
    requestItemRepository.find.mockResolvedValue([
      { loanRequestId: 'req-1', itemId: 'item-1', jumlah: 2 },
    ]);
    itemRepository.createQueryBuilder.mockReturnValue({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([item]),
    });

    const saved = await service.decideByBaum(
      'req-1',
      'kabag-1',
      Role.KABAG_UMUM,
      { keputusan: BaumDecision.SETUJU },
    );

    expect(saved.status).toBe(LoanRequestStatus.DISETUJUI);
    expect(item.jumlahDipinjam).toBe(1); // BR-06: stok fisik tidak berubah saat approval
    expect(historyRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        fromStatus: LoanRequestStatus.DIPROSES_BAUM,
        toStatus: LoanRequestStatus.DISETUJUI,
        actorId: 'kabag-1',
        actorRole: Role.KABAG_UMUM,
        reason: null,
      }),
    );
    expect(notificationsService.notifyKabiroDecision).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        loanRequest: saved,
        decisionStatus: LoanRequestStatus.DISETUJUI,
        actorId: 'kabag-1',
        actorRole: Role.KABAG_UMUM,
        reason: null,
      }),
    );
    expect(approvalLetterPdfService.generateAndSave).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: 'req-1',
      }),
    );
  });

  it('allows KABAG_UMUM to reject via decideByBaum with trimmed reason and notifies Kabiro', async () => {
    const req = {
      id: 'req-1',
      status: LoanRequestStatus.DIPROSES_BAUM,
      roomId: 'room-1',
      labId: null,
      tanggalMulai: '2026-12-30',
      durasiHari: 2,
      unitKerja: 'HIMA SI',
      rejectionReason: null,
    };
    mockDecisionRequest(req);

    const saved = await service.decideByBaum(
      'req-1',
      'kabag-1',
      Role.KABAG_UMUM,
      {
        keputusan: BaumDecision.TOLAK,
        alasan: '  Jadwal berbenturan dengan ujian.  ',
      },
    );

    expect(saved.status).toBe(LoanRequestStatus.DITOLAK);
    expect(saved.rejectionReason).toBe('Jadwal berbenturan dengan ujian.');
    expect(historyRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        fromStatus: LoanRequestStatus.DIPROSES_BAUM,
        toStatus: LoanRequestStatus.DITOLAK,
        actorRole: Role.KABAG_UMUM,
        reason: 'Jadwal berbenturan dengan ujian.',
      }),
    );
    expect(notificationsService.notifyKabiroDecision).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        decisionStatus: LoanRequestStatus.DITOLAK,
        reason: 'Jadwal berbenturan dengan ujian.',
      }),
    );
  });

  it.each([undefined, '', '   '])(
    'rejects decideByBaum with TOLAK when alasan is %j',
    async (alasan) => {
      await expect(
        service.decideByBaum('req-1', 'kabag-1', Role.KABAG_UMUM, {
          keputusan: BaumDecision.TOLAK,
          alasan,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(notificationsService.notifyKabiroDecision).not.toHaveBeenCalled();
    },
  );

  it.each([Role.BAUM_STAFF, Role.KABIRO, Role.TU, Role.MAHASISWA])(
    'forbids %s from calling decideByBaum (BR-04)',
    async (role) => {
      await expect(
        service.decideByBaum('req-1', 'actor-1', role, {
          keputusan: BaumDecision.SETUJU,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(notificationsService.notifyKabiroDecision).not.toHaveBeenCalled();
    },
  );

  it.each([
    LoanRequestStatus.DIAJUKAN,
    LoanRequestStatus.DIVERIFIKASI_TU,
    LoanRequestStatus.DISETUJUI,
  ])(
    'rejects decideByBaum with ConflictException when status is %s',
    async (status) => {
      mockDecisionRequest({
        id: 'req-1',
        status,
        roomId: 'room-1',
        labId: null,
        tanggalMulai: '2026-12-30',
        durasiHari: 2,
      });

      await expect(
        service.decideByBaum('req-1', 'kabag-1', Role.KABAG_UMUM, {
          keputusan: BaumDecision.SETUJU,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(notificationsService.notifyKabiroDecision).not.toHaveBeenCalled();
    },
  );

  it('rejects decideByBaum SETUJU with ConflictException on schedule conflict or insufficient stock without notifying Kabiro', async () => {
    const req = {
      id: 'req-1',
      status: LoanRequestStatus.DIPROSES_BAUM,
      roomId: 'room-1',
      labId: null,
      tanggalMulai: '2026-12-30',
      durasiHari: 2,
    };
    mockDecisionRequest(req, { id: 'req-conflict' });
    roomRepository.findOne.mockResolvedValue({ id: 'room-1', isActive: true });

    await expect(
      service.decideByBaum('req-1', 'kabag-1', Role.KABAG_UMUM, {
        keputusan: BaumDecision.SETUJU,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(notificationsService.notifyKabiroDecision).not.toHaveBeenCalled();

    mockDecisionRequest(req, null);
    requestItemRepository.find.mockResolvedValue([
      { loanRequestId: 'req-1', itemId: 'item-1', jumlah: 5 },
    ]);
    itemRepository.createQueryBuilder.mockReturnValue({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        {
          id: 'item-1',
          nama: 'Proyektor',
          totalStok: 5,
          jumlahDipinjam: 2,
          isActive: true,
        },
      ]),
    });

    await expect(
      service.decideByBaum('req-1', 'kabag-1', Role.KABAG_UMUM, {
        keputusan: BaumDecision.SETUJU,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(notificationsService.notifyKabiroDecision).not.toHaveBeenCalled();
  });

  it('throws NotFoundException in decideByBaum when request does not exist', async () => {
    mockDecisionRequest(null);
    await expect(
      service.decideByBaum('missing', 'kabag-1', Role.KABAG_UMUM, {
        keputusan: BaumDecision.SETUJU,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(notificationsService.notifyKabiroDecision).not.toHaveBeenCalled();
  });

  // ── Handover, return & stock consistency (testing_rules.md #15, #16, #19) ──
  function mockItemQueries(itemsById: Map<string, object>) {
    const setLockCalls: string[] = [];
    itemRepository.createQueryBuilder.mockImplementation(() => {
      let currentId = '';
      const qb: {
        where: jest.Mock;
        andWhere: jest.Mock;
        setLock: jest.Mock;
        getMany: jest.Mock;
        getOne: jest.Mock;
      } = {
        where: jest.fn((_sql: string, params?: { id?: string }) => {
          if (params?.id) currentId = params.id;
          return qb;
        }),
        andWhere: jest.fn().mockReturnThis(),
        setLock: jest.fn((mode: string) => {
          setLockCalls.push(mode);
          return qb;
        }),
        getMany: jest.fn().mockResolvedValue([...itemsById.values()]),
        getOne: jest.fn(async () => itemsById.get(currentId) ?? null),
      };
      return qb;
    });
    return setLockCalls;
  }

  it('handover moves DISETUJUI to DIKELUARKAN, increases jumlahDipinjam, records KELUAR movements and status history (multi-item)', async () => {
    const req = { id: 'req-1', status: LoanRequestStatus.DISETUJUI };
    const reqLockCalls: string[] = [];
    requestRepository.createQueryBuilder.mockImplementation(() => {
      const qb: {
        where: jest.Mock;
        setLock: jest.Mock;
        getOne: jest.Mock;
      } = {
        where: jest.fn().mockReturnThis(),
        setLock: jest.fn((mode: string) => {
          reqLockCalls.push(mode);
          return qb;
        }),
        getOne: jest.fn().mockResolvedValue(req),
      };
      return qb;
    });
    const projector = {
      id: 'item-1',
      nama: 'Proyektor',
      totalStok: 10,
      jumlahDipinjam: 2,
    };
    const mic = {
      id: 'item-2',
      nama: 'Mikrofon',
      totalStok: 5,
      jumlahDipinjam: 1,
    };
    requestItemRepository.find.mockResolvedValue([
      { loanRequestId: 'req-1', itemId: 'item-1', jumlah: 3 },
      { loanRequestId: 'req-1', itemId: 'item-2', jumlah: 2 },
    ]);
    const itemLockCalls = mockItemQueries(
      new Map([
        ['item-1', projector],
        ['item-2', mic],
      ]),
    );

    const saved = await service.handover('req-1', 'baum-1');

    expect(saved.status).toBe(LoanRequestStatus.DIKELUARKAN);
    expect(reqLockCalls).toEqual(['pessimistic_write']);
    expect(itemLockCalls).toEqual(['pessimistic_write', 'pessimistic_write']);
    expect(projector.jumlahDipinjam).toBe(5); // tersedia 10 - 5 = 5
    expect(mic.jumlahDipinjam).toBe(3); // tersedia 5 - 3 = 2
    expect(itemRepository.save).toHaveBeenCalledTimes(2);
    expect(stockMovementRepository.save).toHaveBeenCalledTimes(2);
    expect(stockMovementRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: 'item-1',
        loanRequestId: 'req-1',
        jenis: StockMovementType.KELUAR,
        jumlah: 3,
        actorId: 'baum-1',
      }),
    );
    expect(stockMovementRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: 'item-2',
        loanRequestId: 'req-1',
        jenis: StockMovementType.KELUAR,
        jumlah: 2,
        actorId: 'baum-1',
      }),
    );
    expect(historyRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        loanRequestId: 'req-1',
        fromStatus: LoanRequestStatus.DISETUJUI,
        toStatus: LoanRequestStatus.DIKELUARKAN,
        actorId: 'baum-1',
        actorRole: Role.BAUM_STAFF,
        reason: null,
      }),
    );
  });

  it('returnItems moves DIKELUARKAN to SELESAI, decreases jumlahDipinjam, records KEMBALI movement and status history', async () => {
    const req = { id: 'req-1', status: LoanRequestStatus.DIKELUARKAN };
    mockLockedRequest(req);
    const projector = {
      id: 'item-1',
      nama: 'Proyektor',
      totalStok: 10,
      jumlahDipinjam: 5,
    };
    requestItemRepository.find.mockResolvedValue([
      { loanRequestId: 'req-1', itemId: 'item-1', jumlah: 3 },
    ]);
    mockItemQueries(new Map([['item-1', projector]]));

    const saved = await service.returnItems('req-1', 'baum-1');

    expect(saved.status).toBe(LoanRequestStatus.SELESAI);
    expect(projector.jumlahDipinjam).toBe(2);
    expect(stockMovementRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: 'item-1',
        loanRequestId: 'req-1',
        jenis: StockMovementType.KEMBALI,
        jumlah: 3,
        actorId: 'baum-1',
      }),
    );
    expect(historyRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        fromStatus: LoanRequestStatus.DIKELUARKAN,
        toStatus: LoanRequestStatus.SELESAI,
        actorId: 'baum-1',
        actorRole: Role.BAUM_STAFF,
      }),
    );
  });

  it.each([
    LoanRequestStatus.DRAFT,
    LoanRequestStatus.DIAJUKAN,
    LoanRequestStatus.DIVERIFIKASI_TU,
    LoanRequestStatus.DIPROSES_BAUM,
    LoanRequestStatus.DIKELUARKAN,
    LoanRequestStatus.SELESAI,
    LoanRequestStatus.DITOLAK,
  ])(
    'rejects handover with ConflictException when status is %s without touching stock',
    async (status) => {
      mockLockedRequest({ id: 'req-1', status });
      await expect(service.handover('req-1', 'baum-1')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(itemRepository.save).not.toHaveBeenCalled();
      expect(stockMovementRepository.save).not.toHaveBeenCalled();
    },
  );

  it.each([
    LoanRequestStatus.DISETUJUI,
    LoanRequestStatus.SELESAI,
    LoanRequestStatus.DITOLAK,
  ])(
    'rejects returnItems with ConflictException when status is %s without touching stock',
    async (status) => {
      mockLockedRequest({ id: 'req-1', status });
      await expect(
        service.returnItems('req-1', 'baum-1'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(itemRepository.save).not.toHaveBeenCalled();
      expect(stockMovementRepository.save).not.toHaveBeenCalled();
    },
  );

  it('rejects duplicate stock movements for handover and returnItems', async () => {
    const projector = {
      id: 'item-1',
      nama: 'Proyektor',
      totalStok: 10,
      jumlahDipinjam: 2,
    };
    requestItemRepository.find.mockResolvedValue([
      { loanRequestId: 'req-1', itemId: 'item-1', jumlah: 2 },
    ]);
    mockItemQueries(new Map([['item-1', projector]]));

    mockLockedRequest({ id: 'req-1', status: LoanRequestStatus.DISETUJUI });
    stockMovementRepository.findOne.mockResolvedValueOnce({ id: 'mov-1' });
    await expect(service.handover('req-1', 'baum-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(projector.jumlahDipinjam).toBe(2);
    expect(stockMovementRepository.save).not.toHaveBeenCalled();

    mockLockedRequest({ id: 'req-1', status: LoanRequestStatus.DIKELUARKAN });
    stockMovementRepository.findOne.mockResolvedValueOnce({ id: 'mov-2' });
    await expect(service.returnItems('req-1', 'baum-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(projector.jumlahDipinjam).toBe(2);
    expect(stockMovementRepository.save).not.toHaveBeenCalled();
  });

  it('prevents over-allocation on handover, negative jumlahDipinjam on return, and throws NotFoundException for missing item', async () => {
    requestItemRepository.find.mockResolvedValue([
      { loanRequestId: 'req-1', itemId: 'item-1', jumlah: 5 },
    ]);

    // Over-allocation on handover
    const lowStock = {
      id: 'item-1',
      nama: 'Proyektor',
      totalStok: 6,
      jumlahDipinjam: 2,
    };
    mockLockedRequest({ id: 'req-1', status: LoanRequestStatus.DISETUJUI });
    mockItemQueries(new Map([['item-1', lowStock]]));
    await expect(service.handover('req-1', 'baum-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(lowStock.jumlahDipinjam).toBe(2);
    expect(stockMovementRepository.save).not.toHaveBeenCalled();

    // Negative jumlahDipinjam on return
    const inconsistentStock = {
      id: 'item-1',
      nama: 'Proyektor',
      totalStok: 6,
      jumlahDipinjam: 2,
    };
    mockLockedRequest({ id: 'req-1', status: LoanRequestStatus.DIKELUARKAN });
    mockItemQueries(new Map([['item-1', inconsistentStock]]));
    await expect(service.returnItems('req-1', 'baum-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(inconsistentStock.jumlahDipinjam).toBe(2);
    expect(stockMovementRepository.save).not.toHaveBeenCalled();

    // Missing item on handover
    mockLockedRequest({ id: 'req-1', status: LoanRequestStatus.DISETUJUI });
    mockItemQueries(new Map());
    await expect(service.handover('req-1', 'baum-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('allows only one concurrent handover when transactions serialize on pessimistic lock', async () => {
    const req = { id: 'req-1', status: LoanRequestStatus.DISETUJUI };
    const projector = {
      id: 'item-1',
      nama: 'Proyektor',
      totalStok: 5,
      jumlahDipinjam: 0,
    };
    mockLockedRequest(req);
    requestItemRepository.find.mockResolvedValue([
      { loanRequestId: 'req-1', itemId: 'item-1', jumlah: 3 },
    ]);
    mockItemQueries(new Map([['item-1', projector]]));

    let chain: Promise<unknown> = Promise.resolve();
    requests.manager.transaction.mockImplementation(
      (callback: (m: typeof manager) => Promise<unknown>) => {
        const next = chain.then(() => callback(manager));
        chain = next.catch(() => undefined);
        return next;
      },
    );

    const results = await Promise.allSettled([
      service.handover('req-1', 'baum-1'),
      service.handover('req-1', 'baum-2'),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      ConflictException,
    );
    expect(req.status).toBe(LoanRequestStatus.DIKELUARKAN);
    expect(projector.jumlahDipinjam).toBe(3);
    expect(stockMovementRepository.save).toHaveBeenCalledTimes(1);
  });

  // ── Update loan request during DIAJUKAN only (UAT 24–25 / FR-17, FR-18) ────
  function futureDate(offsetDays: number): string {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + offsetDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  it('UAT 24: allows owner MAHASISWA to update items, schedule, resource, and purpose while DIAJUKAN', async () => {
    const req = {
      id: 'req-1',
      userId: 'stu-1',
      tanggalMulai: futureDate(10),
      durasiHari: 1,
      keperluan: 'Lama',
      unitKerja: 'HIMA SI',
      penanggungJawab: 'Andi',
      kontakPeminjam: '081234567890',
      roomId: 'room-1',
      labId: null,
      status: LoanRequestStatus.DIAJUKAN,
    };
    const newStart = futureDate(14);
    mockDecisionRequest(req, null);
    labRepository.findOne.mockResolvedValue({ id: 'lab-1', isActive: true });
    mockItemQueries(
      new Map([
        [
          'item-1',
          {
            id: 'item-1',
            nama: 'Proyektor',
            totalStok: 5,
            jumlahDipinjam: 1,
            isActive: true,
          },
        ],
      ]),
    );

    const updated = await service.update('stu-1', Role.MAHASISWA, 'req-1', {
      tanggalMulai: newStart,
      durasiHari: 2,
      labId: 'lab-1',
      keperluan: 'Seminar Baru',
      items: [{ itemId: 'item-1', jumlah: 2 }],
    });

    expect(updated.tanggalMulai).toBe(newStart);
    expect(updated.durasiHari).toBe(2);
    expect(updated.roomId).toBeNull();
    expect(updated.labId).toBe('lab-1');
    expect(updated.keperluan).toBe('Seminar Baru');
    expect(updated.barang).toEqual([{ itemId: 'item-1', jumlah: 2 }]);
    expect(requestItemRepository.delete).toHaveBeenCalledWith({
      loanRequestId: 'req-1',
    });
    expect(requestItemRepository.save).toHaveBeenCalledWith([
      { loanRequestId: 'req-1', itemId: 'item-1', jumlah: 2 },
    ]);
    expect(historyRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        loanRequestId: 'req-1',
        fromStatus: LoanRequestStatus.DIAJUKAN,
        toStatus: LoanRequestStatus.DIAJUKAN,
        actorId: 'stu-1',
        actorRole: Role.MAHASISWA,
        reason: expect.stringContaining('Perubahan pengajuan oleh peminjam'),
      }),
    );
  });

  it.each([
    LoanRequestStatus.DRAFT,
    LoanRequestStatus.DIVERIFIKASI_TU,
    LoanRequestStatus.DIPROSES_BAUM,
    LoanRequestStatus.DISETUJUI,
    LoanRequestStatus.DIKELUARKAN,
    LoanRequestStatus.SELESAI,
    LoanRequestStatus.DITOLAK,
  ])(
    'UAT 25: rejects update with ConflictException when status is %s',
    async (status) => {
      mockDecisionRequest({
        id: 'req-1',
        userId: 'stu-1',
        status,
        roomId: 'room-1',
        labId: null,
      });

      await expect(
        service.update('stu-1', Role.MAHASISWA, 'req-1', {
          keperluan: 'Coba ubah',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(requestRepository.save).not.toHaveBeenCalled();
      expect(requestItemRepository.delete).not.toHaveBeenCalled();
    },
  );

  it('enforces ownership, role, existence, and validation rules on update', async () => {
    // Non-MAHASISWA
    await expect(
      service.update('tu-1', Role.TU, 'req-1', { keperluan: 'Ubah' }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Empty DTO
    await expect(
      service.update('stu-1', Role.MAHASISWA, 'req-1', {}),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Both roomId and labId
    await expect(
      service.update('stu-1', Role.MAHASISWA, 'req-1', {
        roomId: 'room-1',
        labId: 'lab-1',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Not found
    mockDecisionRequest(null);
    await expect(
      service.update('stu-1', Role.MAHASISWA, 'missing', {
        keperluan: 'Ubah',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    // Other student's request
    mockDecisionRequest({
      id: 'req-1',
      userId: 'stu-other',
      status: LoanRequestStatus.DIAJUKAN,
    });
    await expect(
      service.update('stu-1', Role.MAHASISWA, 'req-1', { keperluan: 'Ubah' }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // H-7 violation
    mockDecisionRequest({
      id: 'req-1',
      userId: 'stu-1',
      status: LoanRequestStatus.DIAJUKAN,
      tanggalMulai: futureDate(10),
      durasiHari: 1,
      roomId: 'room-1',
      labId: null,
    });
    await expect(
      service.update('stu-1', Role.MAHASISWA, 'req-1', {
        tanggalMulai: futureDate(3),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Duplicate items
    await expect(
      service.update('stu-1', Role.MAHASISWA, 'req-1', {
        items: [
          { itemId: 'item-1', jumlah: 1 },
          { itemId: 'item-1', jumlah: 2 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Schedule conflict
    mockDecisionRequest(
      {
        id: 'req-1',
        userId: 'stu-1',
        status: LoanRequestStatus.DIAJUKAN,
        tanggalMulai: futureDate(10),
        durasiHari: 1,
        roomId: 'room-1',
        labId: null,
      },
      { id: 'req-conflict' },
    );
    roomRepository.findOne.mockResolvedValue({ id: 'room-1', isActive: true });
    await expect(
      service.update('stu-1', Role.MAHASISWA, 'req-1', {
        tanggalMulai: futureDate(12),
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    // Missing item
    mockDecisionRequest({
      id: 'req-1',
      userId: 'stu-1',
      status: LoanRequestStatus.DIAJUKAN,
      tanggalMulai: futureDate(10),
      durasiHari: 1,
      roomId: 'room-1',
      labId: null,
    });
    mockItemQueries(new Map());
    await expect(
      service.update('stu-1', Role.MAHASISWA, 'req-1', {
        items: [{ itemId: 'item-missing', jumlah: 1 }],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    // Insufficient stock
    mockItemQueries(
      new Map([
        [
          'item-1',
          {
            id: 'item-1',
            nama: 'Proyektor',
            totalStok: 3,
            jumlahDipinjam: 2,
            isActive: true,
          },
        ],
      ]),
    );
    await expect(
      service.update('stu-1', Role.MAHASISWA, 'req-1', {
        items: [{ itemId: 'item-1', jumlah: 5 }],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('UAT 25 (FR-18 guard): forbids uploading documents after TU verification', async () => {
    requests.findOne.mockResolvedValue({
      id: 'req-1',
      userId: 'stu-1',
      status: LoanRequestStatus.DIVERIFIKASI_TU,
    });

    await expect(
      service.addDocument(
        'stu-1',
        Role.MAHASISWA,
        'req-1',
        LoanDocumentType.KTM,
        {
          originalname: 'ktm.jpg',
          mimetype: 'image/jpeg',
          size: 1024,
          buffer: Buffer.from('fake'),
        },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('records audit log when MAHASISWA uploads a document on DRAFT or DIAJUKAN', async () => {
    requests.findOne.mockResolvedValue({
      id: 'req-1',
      userId: 'stu-1',
      status: LoanRequestStatus.DRAFT,
    });

    documentRepository.find.mockResolvedValueOnce([]);
    const savedDoc = await service.addDocument(
      'stu-1',
      Role.MAHASISWA,
      'req-1',
      LoanDocumentType.KTM,
      {
        originalname: 'ktm.jpg',
        mimetype: 'image/jpeg',
        size: 1024,
        buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      },
    );

    try {
      expect(savedDoc.jenis).toBe(LoanDocumentType.KTM);
      expect(savedDoc).not.toHaveProperty('storagePath');
      expect(historyRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          loanRequestId: 'req-1',
          fromStatus: LoanRequestStatus.DRAFT,
          toStatus: LoanRequestStatus.DRAFT,
          actorId: 'stu-1',
          actorRole: Role.MAHASISWA,
          reason: `Unggah dokumen ${LoanDocumentType.KTM}`,
        }),
      );
    } finally {
      const createdArg = documentRepository.create.mock.calls[0]?.[0] as
        | { storagePath?: string }
        | undefined;
      if (createdArg?.storagePath) {
        await unlink(resolve(process.cwd(), createdArg.storagePath)).catch(
          () => undefined,
        );
      }
    }
  });

  // ── Approval letter PDF download (UAT 29 & 33 / BR-10, testing_rules #13) ─
  it('allows owner MAHASISWA and BAUM roles to download approval letter PDF after DISETUJUI', async () => {
    requests.findOne.mockResolvedValue({
      id: '550e8400-e29b-41d4-a716-446655440010',
      userId: 'stu-1',
      status: LoanRequestStatus.DISETUJUI,
    });
    const pdf = await service.getApprovalLetterPdf(
      '550e8400-e29b-41d4-a716-446655440010',
      'stu-1',
      Role.MAHASISWA,
    );
    expect(pdf.filename).toBe(
      'surat-persetujuan-550e8400-e29b-41d4-a716-446655440010.pdf',
    );
    expect(pdf.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const baumPdf = await service.getApprovalLetterPdf(
      '550e8400-e29b-41d4-a716-446655440010',
      'baum-1',
      Role.BAUM_STAFF,
    );
    expect(baumPdf.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('rejects PDF download before DISETUJUI (409) and for unauthorized student or cross-faculty TU (403)', async () => {
    requests.findOne.mockResolvedValueOnce(null);
    await expect(
      service.getApprovalLetterPdf('missing', 'stu-1', Role.MAHASISWA),
    ).rejects.toBeInstanceOf(NotFoundException);

    requests.findOne.mockResolvedValueOnce({
      id: 'req-1',
      userId: 'stu-1',
      status: LoanRequestStatus.DIPROSES_BAUM,
    });
    await expect(
      service.getApprovalLetterPdf('req-1', 'stu-1', Role.MAHASISWA),
    ).rejects.toBeInstanceOf(ConflictException);

    requests.findOne.mockResolvedValueOnce({
      id: 'req-1',
      userId: 'stu-other',
      status: LoanRequestStatus.DISETUJUI,
    });
    await expect(
      service.getApprovalLetterPdf('req-1', 'stu-1', Role.MAHASISWA),
    ).rejects.toBeInstanceOf(ForbiddenException);

    requests.findOne.mockResolvedValueOnce({
      id: 'req-fti',
      userId: 'stu-fti',
      status: LoanRequestStatus.DISETUJUI,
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
      });
    facultiesRepo.findOne.mockResolvedValueOnce({ id: 'fac-fiksi' });
    await expect(
      service.getApprovalLetterPdf('req-fti', 'tu-fiksi', Role.TU),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('BUG-01: menghitung endDate kalender secara akurat (2026-12-30 + 2 hari = 2027-01-01) dan menolak jadwal bentrok di dalam transaksi', async () => {
    const futureStart = new Date();
    futureStart.setDate(futureStart.getDate() + 10);
    const yyyy = futureStart.getFullYear();
    const mm = String(futureStart.getMonth() + 1).padStart(2, '0');
    const dd = String(futureStart.getDate()).padStart(2, '0');
    const startYmd = `${yyyy}-${mm}-${dd}`;
    const expectedEndYmd = new Date(
      Date.UTC(futureStart.getFullYear(), futureStart.getMonth(), futureStart.getDate() + 2),
    )
      .toISOString()
      .slice(0, 10);

    // Pastikan helper addDaysToYmd tidak tergeser 1 hari pada zona waktu lokal (mis. Asia/Jakarta)
    expect(service['addDaysToYmd']('2026-12-30', 2)).toBe('2027-01-01');

    (roomsRepo as unknown as { findOne: jest.Mock }).findOne = jest
      .fn()
      .mockResolvedValue({ id: 'room-1', isActive: true });
    itemsRepo.find.mockResolvedValue([
      { id: 'item-1', nama: 'Proyektor', totalStok: 5, jumlahDipinjam: 0, isActive: true },
    ]);
    roomRepository.findOne.mockResolvedValue({ id: 'room-1', isActive: true });

    const qbSpy = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue({ id: 'existing-req' }),
    };
    requestRepository.createQueryBuilder.mockReturnValueOnce(qbSpy);

    await expect(
      service.create(
        'stu-1',
        {
          tanggalMulai: startYmd,
          durasiHari: 2,
          keperluan: 'Uji overlap',
          unitKerja: 'HIMA SI',
          penanggungJawab: 'Budi',
          kontakPeminjam: '08123456789',
          roomId: 'room-1',
          items: [{ itemId: 'item-1', jumlah: 1 }],
        },
        Role.MAHASISWA,
      ),
    ).rejects.toThrow(ConflictException);

    expect(roomRepository.findOne).toHaveBeenCalledWith({
      where: { id: 'room-1', isActive: true },
      lock: { mode: 'pessimistic_write' },
    });
    expect(qbSpy.andWhere).toHaveBeenCalledWith(
      'other.tanggalMulai < :endDate',
      { endDate: expectedEndYmd },
    );
  });

  it('CR-03: menolak file dengan MIME palsu, menghapus file saat transaksi gagal, mengganti dokumen lama, dan tidak mengekspos storagePath', async () => {
    requests.findOne.mockResolvedValue({
      id: 'req-doc-1',
      userId: 'stu-1',
      status: LoanRequestStatus.DRAFT,
    });

    await expect(
      service.addDocument('stu-1', Role.MAHASISWA, 'req-doc-1', LoanDocumentType.KTM, {
        originalname: 'palsu.pdf',
        mimetype: 'application/pdf',
        size: 16,
        buffer: Buffer.from('NOT-A-REAL-PDF'),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Simulasikan upload PDF valid saat sudah ada dokumen KTM sebelumnya
    const prevRelativePath = 'storage/private/documents/old-ktm-test';
    const prevAbsPath = resolve(process.cwd(), prevRelativePath);
    const { mkdir, writeFile } = await import('node:fs/promises');
    await mkdir(resolve(process.cwd(), 'storage', 'private', 'documents'), {
      recursive: true,
    });
    await writeFile(prevAbsPath, Buffer.from('%PDF-1.4 old'));

    documentRepository.find.mockResolvedValueOnce([
      { id: 'old-doc-id', storagePath: prevRelativePath },
    ]);
    (documentRepository as unknown as { delete: jest.Mock }).delete = jest
      .fn()
      .mockResolvedValue({ affected: 1 });
    documentRepository.save.mockImplementationOnce(async (doc) => ({
      id: 'new-doc-id',
      createdAt: new Date('2026-12-23T00:00:00.000Z'),
      ...doc,
    }));

    const uploaded = await service.addDocument(
      'stu-1',
      Role.MAHASISWA,
      'req-doc-1',
      LoanDocumentType.KTM,
      {
        originalname: 'ktm.pdf',
        mimetype: 'application/pdf',
        size: 12,
        buffer: Buffer.from('%PDF-1.4 ok!'),
      },
    );

    expect(uploaded).not.toHaveProperty('storagePath');
    expect(uploaded).toMatchObject({
      id: 'new-doc-id',
      loanRequestId: 'req-doc-1',
      jenis: LoanDocumentType.KTM,
      namaAsli: 'ktm.pdf',
    });

    // Bersihkan file baru yang dibuat selama unit test
    const savedArg = documentRepository.create.mock.calls[0][0] as {
      storagePath: string;
    };
    await unlink(resolve(process.cwd(), savedArg.storagePath)).catch(
      () => undefined,
    );
  });

  it('CR-08: validasi batas H-7 konsisten menggunakan tanggal kalender WIB sekitar tengah malam UTC', () => {
    // 2026-12-22 17:30 UTC == 2026-12-23 00:30 WIB -> H+7 minimal adalah 2026-12-30
    const midnightWibMoment = new Date('2026-12-22T17:30:00.000Z');

    expect(() =>
      service['assertMinimumAdvanceDaysWib']('2026-12-29', midnightWibMoment),
    ).toThrow(BadRequestException);

    expect(() =>
      service['assertMinimumAdvanceDaysWib']('2026-12-30', midnightWibMoment),
    ).not.toThrow();
  });

  // ── Sinkronisasi K-01 Opsi A, PM-CR-29-02, & F-03 ─────────────────────────
  it('K-01: create() menolak pengajuan jika total kuota terpakai oleh reservasi aktif overlap (409) dan mengunci item ascending', async () => {
    const startYmd = futureDate(10);
    (roomsRepo as unknown as { findOne: jest.Mock }).findOne = jest
      .fn()
      .mockResolvedValue({ id: 'room-1', isActive: true });
    itemsRepo.find.mockResolvedValue([
      { id: 'item-b', nama: 'Mikrofon', totalStok: 10, jumlahDipinjam: 2, isActive: true },
      { id: 'item-a', nama: 'Proyektor', totalStok: 10, jumlahDipinjam: 2, isActive: true },
    ]);
    roomRepository.findOne.mockResolvedValue({ id: 'room-1', isActive: true });
    requestRepository.createQueryBuilder.mockReturnValueOnce({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    });

    const itemOrderSpy = jest.fn().mockReturnThis();
    itemRepository.createQueryBuilder.mockReturnValueOnce({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: itemOrderSpy,
      setLock: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        { id: 'item-a', nama: 'Proyektor', totalStok: 10, jumlahDipinjam: 2, isActive: true },
        { id: 'item-b', nama: 'Mikrofon', totalStok: 10, jumlahDipinjam: 2, isActive: true },
      ]),
    });

    // Pengajuan lain sudah mereservasi 5 unit item-a pada hari yang sama -> sisa 10 - 2 - 5 = 3
    requestItemRepository.createQueryBuilder.mockReturnValueOnce({
      innerJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([
        {
          itemId: 'item-a',
          jumlah: '5',
          tanggalMulai: startYmd,
          durasiHari: 2,
        },
      ]),
    });

    await expect(
      service.create(
        'stu-1',
        {
          tanggalMulai: startYmd,
          durasiHari: 2,
          keperluan: 'Overcommit check',
          unitKerja: 'HIMA SI',
          penanggungJawab: 'Budi',
          kontakPeminjam: '08123456789',
          roomId: 'room-1',
          items: [
            { itemId: 'item-b', jumlah: 1 },
            { itemId: 'item-a', jumlah: 4 }, // > sisa 3
          ],
        },
        Role.MAHASISWA,
      ),
    ).rejects.toThrow('Stok barang Proyektor tidak mencukupi pada tanggal yang diminta.');

    expect(itemOrderSpy).toHaveBeenCalledWith('item.id', 'ASC');
  });

  it('K-01: decideByBaum & submit menolak saat reservasi aktif lain overlap dan melampaui kuota Opsi A', async () => {
    const startYmd = futureDate(12);
    const req = {
      id: 'req-target',
      userId: 'stu-1',
      status: LoanRequestStatus.DIPROSES_BAUM,
      roomId: 'room-1',
      labId: null,
      tanggalMulai: startYmd,
      durasiHari: 2,
    };
    mockDecisionRequest(req, null);
    roomRepository.findOne.mockResolvedValue({ id: 'room-1', isActive: true });
    requestItemRepository.find.mockResolvedValue([
      { loanRequestId: 'req-target', itemId: 'item-1', jumlah: 4 },
    ]);
    itemRepository.createQueryBuilder.mockReturnValueOnce({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        { id: 'item-1', nama: 'Proyektor', totalStok: 10, jumlahDipinjam: 3, isActive: true },
      ]),
    });
    // Reservasi aktif pada tanggal yang tumpang tindih = 5 -> sisa 10 - 3 - 5 = 2 < 4
    requestItemRepository.createQueryBuilder.mockReturnValueOnce({
      innerJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([
        { itemId: 'item-1', jumlah: '5', tanggalMulai: startYmd, durasiHari: 1 },
      ]),
    });

    await expect(
      service.decideByBaum('req-target', 'kabag-1', Role.KABAG_UMUM, {
        keputusan: BaumDecision.SETUJU,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(notificationsService.notifyKabiroDecision).not.toHaveBeenCalled();

    // Uji submit() dengan kondisi overlap yang sama
    const draft = {
      ...req,
      status: LoanRequestStatus.DRAFT,
    };
    requests.findOne.mockResolvedValueOnce(draft);
    usersRepo.findOne.mockResolvedValueOnce({
      id: 'stu-1',
      role: Role.MAHASISWA,
      isActive: true,
      namaLengkap: 'Mahasiswa SI',
      nim: '2024001',
      fakultasId: 'fac-fiksi',
    });
    facultiesRepo.findOne.mockResolvedValueOnce({ id: 'fac-fiksi', nama: 'FIKSI' });
    documentsRepo.find.mockResolvedValueOnce(completeDocs);
    mockDecisionRequest({ ...draft }, null);
    itemRepository.createQueryBuilder.mockReturnValueOnce({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        { id: 'item-1', nama: 'Proyektor', totalStok: 10, jumlahDipinjam: 3, isActive: true },
      ]),
    });
    requestItemRepository.createQueryBuilder.mockReturnValueOnce({
      innerJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([
        { itemId: 'item-1', jumlah: '5', tanggalMulai: startYmd, durasiHari: 1 },
      ]),
    });

    await expect(
      service.submit('stu-1', 'req-target', Role.MAHASISWA),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('K-01: update() mengizinkan perubahan saat reservasi lain tidak tumpang tindih tanggal (termasuk DIKELUARKAN tidak double-count)', async () => {
    const newStart = futureDate(20);
    const req = {
      id: 'req-1',
      userId: 'stu-1',
      tanggalMulai: futureDate(10),
      durasiHari: 1,
      keperluan: 'Awal',
      unitKerja: 'BEM',
      penanggungJawab: 'Andi',
      kontakPeminjam: '0812345',
      roomId: 'room-1',
      labId: null,
      status: LoanRequestStatus.DIAJUKAN,
    };
    mockDecisionRequest(req, null);
    roomRepository.findOne.mockResolvedValue({ id: 'room-1', isActive: true });
    requestItemRepository.find.mockResolvedValue([
      { loanRequestId: 'req-1', itemId: 'item-1', jumlah: 6 },
    ]);
    itemRepository.createQueryBuilder.mockReturnValueOnce({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        { id: 'item-1', nama: 'Kursi', totalStok: 10, jumlahDipinjam: 4, isActive: true },
      ]),
    });
    // Reservasi lain di tanggal berbeda (futureDate(10) bukan futureDate(20))
    requestItemRepository.createQueryBuilder.mockReturnValueOnce({
      innerJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([
        { itemId: 'item-1', jumlah: '5', tanggalMulai: futureDate(10), durasiHari: 1 },
      ]),
    });

    const updated = await service.update('stu-1', Role.MAHASISWA, 'req-1', {
      tanggalMulai: newStart,
    });
    expect(updated.tanggalMulai).toBe(newStart);
  });

  it('PM-CR-29-02 & F-03: transition(approve/reject) KABAG_UMUM mendelegasikan ke decideByBaum() dan gagal PDF tidak menggagalkan approval', async () => {
    const req = {
      id: 'req-pdf-fail',
      status: LoanRequestStatus.DIPROSES_BAUM,
      roomId: 'room-1',
      labId: null,
      tanggalMulai: '2026-12-30',
      durasiHari: 1,
      rejectionReason: null,
    };
    mockDecisionRequest(req, null);
    roomRepository.findOne.mockResolvedValue({ id: 'room-1', isActive: true });
    requestItemRepository.find.mockResolvedValue([
      { loanRequestId: 'req-pdf-fail', itemId: 'item-1', jumlah: 2 },
    ]);
    itemRepository.createQueryBuilder.mockReturnValueOnce({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        { id: 'item-1', nama: 'Proyektor', totalStok: 5, jumlahDipinjam: 0, isActive: true },
      ]),
    });
    approvalLetterPdfService.generateAndSave.mockRejectedValueOnce(
      new Error('Disk penuh sementara'),
    );

    const approved = await service.transition(
      'req-pdf-fail',
      'kabag-1',
      Role.KABAG_UMUM,
      'approve',
    );
    expect(approved.status).toBe(LoanRequestStatus.DISETUJUI);
    expect(notificationsService.notifyKabiroDecision).toHaveBeenCalledTimes(1);

    // Delegasi reject oleh KABAG_UMUM
    mockDecisionRequest({ ...req, status: LoanRequestStatus.DIPROSES_BAUM }, null);
    const rejected = await service.transition(
      'req-pdf-fail',
      'kabag-1',
      Role.KABAG_UMUM,
      'reject',
      '  Ruang dipakai wisuda  ',
    );
    expect(rejected.status).toBe(LoanRequestStatus.DITOLAK);
    expect(rejected.rejectionReason).toBe('Ruang dipakai wisuda');
    expect(notificationsService.notifyKabiroDecision).toHaveBeenCalledTimes(2);
  });
});
