import { ForbiddenException } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { LoanRequestStatus } from '../common/enums/loan-request-status.enum';
import { Role } from '../common/enums/role.enum';

describe('DashboardService (role-scoped aggregation)', () => {
  let service: DashboardService;
  let requestsRepo: {
    createQueryBuilder: jest.Mock;
    find: jest.Mock;
  };
  let requestItemsRepo: { find: jest.Mock };
  let itemsRepo: { find: jest.Mock };
  let roomsRepo: { find: jest.Mock };
  let labsRepo: { find: jest.Mock };
  let usersRepo: { find: jest.Mock; findOne: jest.Mock };
  let facultiesRepo: { find: jest.Mock; findOne: jest.Mock };
  let notificationsRepo: { count: jest.Mock };

  beforeEach(() => {
    requestsRepo = {
      createQueryBuilder: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
    };
    requestItemsRepo = { find: jest.fn().mockResolvedValue([]) };
    itemsRepo = { find: jest.fn().mockResolvedValue([]) };
    roomsRepo = { find: jest.fn().mockResolvedValue([]) };
    labsRepo = { find: jest.fn().mockResolvedValue([]) };
    usersRepo = { find: jest.fn().mockResolvedValue([]), findOne: jest.fn() };
    facultiesRepo = { find: jest.fn().mockResolvedValue([]), findOne: jest.fn() };
    notificationsRepo = { count: jest.fn().mockResolvedValue(0) };

    service = new DashboardService(
      requestsRepo as never,
      requestItemsRepo as never,
      itemsRepo as never,
      roomsRepo as never,
      labsRepo as never,
      usersRepo as never,
      facultiesRepo as never,
      notificationsRepo as never,
    );
  });

  function mockCountQb(
    rows: Array<{ status: LoanRequestStatus; jumlah: string }>,
  ) {
    const qb = {
      innerJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue(rows),
      getMany: jest.fn().mockResolvedValue([]),
    };
    return qb;
  }

  it('returns aggregated DIKELUARKAN requests, active rooms/labs, borrowed items, and stock summary for BAUM_STAFF', async () => {
    requestsRepo.createQueryBuilder.mockReturnValue(
      mockCountQb([
        { status: LoanRequestStatus.DISETUJUI, jumlah: '1' },
        { status: LoanRequestStatus.DIKELUARKAN, jumlah: '2' },
        { status: LoanRequestStatus.SELESAI, jumlah: '4' },
      ]),
    );
    requestsRepo.find.mockResolvedValue([
      {
        id: 'req-issued-1',
        userId: 'stu-1',
        status: LoanRequestStatus.DIKELUARKAN,
        tanggalMulai: '2026-12-20',
        durasiHari: 2,
        keperluan: 'Seminar',
        unitKerja: 'HIMA SI',
        roomId: 'room-1',
        labId: null,
      },
      {
        id: 'req-issued-2',
        userId: 'stu-2',
        status: LoanRequestStatus.DIKELUARKAN,
        tanggalMulai: '2026-12-21',
        durasiHari: 1,
        keperluan: 'Praktikum',
        unitKerja: 'HIMA IF',
        roomId: null,
        labId: 'lab-1',
      },
      {
        id: 'req-approved-1',
        userId: 'stu-1',
        status: LoanRequestStatus.DISETUJUI,
        tanggalMulai: '2026-12-25',
        durasiHari: 1,
        keperluan: 'Rapat',
        unitKerja: 'BEM',
        roomId: 'room-2',
        labId: null,
      },
    ]);
    itemsRepo.find
      .mockResolvedValueOnce([
        {
          id: 'item-1',
          kode: 'BRG-1',
          nama: 'Proyektor',
          kategori: 'Elektronik',
          totalStok: 10,
          jumlahDipinjam: 4,
          isActive: true,
        },
        {
          id: 'item-2',
          kode: 'BRG-2',
          nama: 'Kabel HDMI',
          kategori: 'Aksesoris',
          totalStok: 2,
          jumlahDipinjam: 2,
          isActive: true,
        },
      ])
      .mockResolvedValue([
        {
          id: 'item-1',
          kode: 'BRG-1',
          nama: 'Proyektor',
          kategori: 'Elektronik',
        },
        {
          id: 'item-2',
          kode: 'BRG-2',
          nama: 'Kabel HDMI',
          kategori: 'Aksesoris',
        },
      ]);
    requestItemsRepo.find.mockResolvedValue([
      { loanRequestId: 'req-issued-1', itemId: 'item-1', jumlah: 2 },
      { loanRequestId: 'req-issued-2', itemId: 'item-1', jumlah: 2 },
      { loanRequestId: 'req-issued-2', itemId: 'item-2', jumlah: 2 },
    ]);
    roomsRepo.find.mockResolvedValue([
      { id: 'room-1', kode: '6.1', lantai: 6, nomor: 1 },
      { id: 'room-2', kode: '6.2', lantai: 6, nomor: 2 },
    ]);
    labsRepo.find.mockResolvedValue([
      { id: 'lab-1', kode: 'LAB-1', nama: 'Lab Komputer 1', pengelola: 'FIKSI' },
    ]);
    usersRepo.find.mockResolvedValue([
      { id: 'stu-1', namaLengkap: 'Andi', nim: '001', fakultasId: 'fac-1' },
      { id: 'stu-2', namaLengkap: 'Budi', nim: '002', fakultasId: 'fac-1' },
    ]);
    facultiesRepo.find.mockResolvedValue([
      { id: 'fac-1', nama: 'Fakultas Fiksi' },
    ]);

    const result = (await service.getDashboard(
      'baum-1',
      Role.BAUM_STAFF,
    )) as Record<string, unknown>;

    expect(result.role).toBe(Role.BAUM_STAFF);
    expect(result.ringkasanStatus).toEqual({
      DIVERIFIKASI_TU: 0,
      DIPROSES_BAUM: 0,
      DISETUJUI: 1,
      DIKELUARKAN: 2,
      SELESAI: 4,
      DITOLAK: 0,
    });
    expect(result.pengajuanDikeluarkan).toHaveLength(2);
    expect(result.saranaSedangDipakai).toHaveLength(3);
    expect(result.barangSedangDipinjam).toEqual([
      {
        itemId: 'item-1',
        kode: 'BRG-1',
        nama: 'Proyektor',
        kategori: 'Elektronik',
        jumlahSedangDipinjam: 4,
        jumlahPengajuan: 2,
      },
      {
        itemId: 'item-2',
        kode: 'BRG-2',
        nama: 'Kabel HDMI',
        kategori: 'Aksesoris',
        jumlahSedangDipinjam: 2,
        jumlahPengajuan: 1,
      },
    ]);
    expect(result.ringkasanStok).toEqual({
      totalJenisBarang: 2,
      totalUnitStok: 12,
      totalUnitDipinjam: 6,
      totalUnitTersedia: 6,
      jumlahBarangStokHabis: 1,
      stokTerbaru: [
        {
          id: 'item-1',
          kode: 'BRG-1',
          nama: 'Proyektor',
          kategori: 'Elektronik',
          totalStok: 10,
          jumlahDipinjam: 4,
          stokTersedia: 6,
        },
        {
          id: 'item-2',
          kode: 'BRG-2',
          nama: 'Kabel HDMI',
          kategori: 'Aksesoris',
          totalStok: 2,
          jumlahDipinjam: 2,
          stokTersedia: 0,
        },
      ],
    });
    expect(result).not.toHaveProperty('notifikasiBelumDiketahui');
  });

  it('includes notifikasiBelumDiketahui for KABIRO', async () => {
    requestsRepo.createQueryBuilder.mockReturnValue(mockCountQb([]));
    notificationsRepo.count.mockResolvedValue(3);

    const result = (await service.getDashboard(
      'kabiro-1',
      Role.KABIRO,
    )) as Record<string, unknown>;

    expect(result.role).toBe(Role.KABIRO);
    expect(result.notifikasiBelumDiketahui).toBe(3);
    expect(notificationsRepo.count).toHaveBeenCalledWith({
      where: { recipientId: 'kabiro-1', isAcknowledged: false },
    });
  });

  it('scopes TU dashboard strictly to TU faculty (BR-03) and rejects invalid TU accounts', async () => {
    usersRepo.findOne.mockResolvedValueOnce({
      id: 'tu-bad',
      role: Role.TU,
      fakultasId: null,
      isActive: true,
    });
    await expect(service.getDashboard('tu-bad', Role.TU)).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    usersRepo.findOne.mockResolvedValueOnce({
      id: 'tu-fiksi',
      role: Role.TU,
      fakultasId: 'fac-fiksi',
      isActive: true,
    });
    facultiesRepo.findOne.mockResolvedValueOnce({
      id: 'fac-fiksi',
      nama: 'Fakultas Fiksi',
    });
    const countQb = mockCountQb([
      { status: LoanRequestStatus.DIAJUKAN, jumlah: '5' },
      { status: LoanRequestStatus.DIKELUARKAN, jumlah: '1' },
    ]);
    const listQb = mockCountQb([]);
    requestsRepo.createQueryBuilder
      .mockReturnValueOnce(countQb)
      .mockReturnValueOnce(listQb);

    const result = (await service.getDashboard(
      'tu-fiksi',
      Role.TU,
    )) as Record<string, unknown>;

    expect(result.role).toBe(Role.TU);
    expect(result.fakultas).toEqual({
      id: 'fac-fiksi',
      nama: 'Fakultas Fiksi',
    });
    expect(result.menungguVerifikasiTu).toBe(5);
    expect(countQb.where).toHaveBeenCalledWith(
      'student.fakultasId = :facultyId',
      { facultyId: 'fac-fiksi' },
    );
    expect(listQb.where).toHaveBeenCalledWith(
      'student.fakultasId = :facultyId',
      { facultyId: 'fac-fiksi' },
    );
  });

  it('scopes MAHASISWA dashboard strictly to own loan requests', async () => {
    const countQb = mockCountQb([
      { status: LoanRequestStatus.DRAFT, jumlah: '1' },
      { status: LoanRequestStatus.DIAJUKAN, jumlah: '2' },
    ]);
    requestsRepo.createQueryBuilder.mockReturnValueOnce(countQb);
    requestsRepo.find.mockResolvedValueOnce([
      {
        id: 'req-own',
        userId: 'stu-1',
        status: LoanRequestStatus.DIAJUKAN,
        tanggalMulai: '2026-12-30',
        durasiHari: 1,
        keperluan: 'Rapat',
        unitKerja: 'HIMA SI',
        roomId: null,
        labId: null,
      },
    ]);

    const result = (await service.getDashboard(
      'stu-1',
      Role.MAHASISWA,
    )) as Record<string, unknown>;

    expect(result.role).toBe(Role.MAHASISWA);
    expect(countQb.where).toHaveBeenCalledWith('request.userId = :actorId', {
      actorId: 'stu-1',
    });
    expect(result.pengajuanAktif).toHaveLength(1);
    expect(result.ringkasanStatus).toEqual(
      expect.objectContaining({
        DRAFT: 1,
        DIAJUKAN: 2,
        DISETUJUI: 0,
      }),
    );
  });

  it('memisahkan ruangSedangDipakai, labSedangDipakai, dan menandai pengajuanMelewatiBatasWaktu di dashboard BAUM', async () => {
    requestsRepo.createQueryBuilder.mockReturnValue(mockCountQb([]));
    const staleDate = new Date(Date.now() - 30 * 3_600_000);
    const freshDate = new Date(Date.now() - 2 * 3_600_000);

    requestsRepo.find.mockResolvedValue([
      {
        id: 'req-overdue',
        userId: 'stu-1',
        status: LoanRequestStatus.DIVERIFIKASI_TU,
        tanggalMulai: '2026-12-25',
        durasiHari: 1,
        keperluan: 'Lomba',
        unitKerja: 'BEM',
        roomId: null,
        labId: null,
        updatedAt: staleDate,
        createdAt: staleDate,
      },
      {
        id: 'req-fresh',
        userId: 'stu-1',
        status: LoanRequestStatus.DIPROSES_BAUM,
        tanggalMulai: '2026-12-26',
        durasiHari: 1,
        keperluan: 'Seminar',
        unitKerja: 'HIMA SI',
        roomId: null,
        labId: null,
        updatedAt: freshDate,
        createdAt: freshDate,
      },
      {
        id: 'req-room',
        userId: 'stu-1',
        status: LoanRequestStatus.DIKELUARKAN,
        tanggalMulai: '2026-12-20',
        durasiHari: 1,
        keperluan: 'Rapat',
        unitKerja: 'HIMA SI',
        roomId: 'room-1',
        labId: null,
      },
      {
        id: 'req-lab',
        userId: 'stu-2',
        status: LoanRequestStatus.DISETUJUI,
        tanggalMulai: '2026-12-21',
        durasiHari: 1,
        keperluan: 'Praktikum',
        unitKerja: 'HIMA IF',
        roomId: null,
        labId: 'lab-1',
      },
    ]);
    roomsRepo.find.mockResolvedValue([
      { id: 'room-1', kode: '6.1', lantai: 6, nomor: 1 },
    ]);
    labsRepo.find.mockResolvedValue([
      { id: 'lab-1', kode: 'LAB-1', nama: 'Lab Komputer 1', pengelola: 'FIKSI' },
    ]);

    const result = (await service.getDashboard(
      'baum-1',
      Role.BAUM_STAFF,
    )) as Record<string, unknown>;

    expect(result.ruangSedangDipakai).toHaveLength(1);
    expect(result.labSedangDipakai).toHaveLength(1);
    expect(result.jumlahMelewatiBatasWaktu).toBe(1);
    expect(result.pengajuanMelewatiBatasWaktu).toEqual([
      expect.objectContaining({
        id: 'req-overdue',
        melewatiBatasWaktuTunggu: true,
        batasWaktuTungguJam: 24,
      }),
    ]);
  });
});
