import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { LoanRequest } from '../loan-requests/entities/loan-request.entity';
import { LoanRequestItem } from '../loan-requests/entities/loan-request-item.entity';
import { Item } from '../items/entities/item.entity';
import { Room } from '../rooms/entities/room.entity';
import { Lab } from '../labs/entities/lab.entity';
import { User } from '../users/entities/user.entity';
import { Faculty } from '../faculties/entities/faculty.entity';
import { Notification } from '../notifications/entities/notification.entity';
import { LoanRequestStatus } from '../common/enums/loan-request-status.enum';
import { Role } from '../common/enums/role.enum';
import { evaluateLoanWaitSla } from '../common/utils/loan-wait-sla.util';

const BAUM_DASHBOARD_STATUSES: LoanRequestStatus[] = [
  LoanRequestStatus.DIVERIFIKASI_TU,
  LoanRequestStatus.DIPROSES_BAUM,
  LoanRequestStatus.DISETUJUI,
  LoanRequestStatus.DIKELUARKAN,
  LoanRequestStatus.SELESAI,
  LoanRequestStatus.DITOLAK,
];

const TU_DASHBOARD_STATUSES: LoanRequestStatus[] = [
  LoanRequestStatus.DIAJUKAN,
  LoanRequestStatus.DIVERIFIKASI_TU,
  LoanRequestStatus.DIPROSES_BAUM,
  LoanRequestStatus.DISETUJUI,
  LoanRequestStatus.DIKELUARKAN,
  LoanRequestStatus.SELESAI,
  LoanRequestStatus.DITOLAK,
];

const STUDENT_ACTIVE_STATUSES: LoanRequestStatus[] = [
  LoanRequestStatus.DIAJUKAN,
  LoanRequestStatus.DIVERIFIKASI_TU,
  LoanRequestStatus.DIPROSES_BAUM,
  LoanRequestStatus.DISETUJUI,
  LoanRequestStatus.DIKELUARKAN,
];

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(LoanRequest)
    private readonly requests: Repository<LoanRequest>,
    @InjectRepository(LoanRequestItem)
    private readonly requestItems: Repository<LoanRequestItem>,
    @InjectRepository(Item)
    private readonly items: Repository<Item>,
    @InjectRepository(Room)
    private readonly rooms: Repository<Room>,
    @InjectRepository(Lab)
    private readonly labs: Repository<Lab>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(Faculty)
    private readonly faculties: Repository<Faculty>,
    @InjectRepository(Notification)
    private readonly notifications: Repository<Notification>,
  ) {}

  async getDashboard(actorId: string, role: Role) {
    if (
      role === Role.BAUM_STAFF ||
      role === Role.KABAG_UMUM ||
      role === Role.KABIRO
    ) {
      return this.getBaumDashboard(actorId, role);
    }
    if (role === Role.TU) {
      return this.getTuDashboard(actorId);
    }
    if (role === Role.MAHASISWA) {
      return this.getStudentDashboard(actorId);
    }
    throw new ForbiddenException('Role tidak memiliki akses ke dashboard.');
  }

  private async getBaumDashboard(actorId: string, role: Role) {
    const rawCounts = await this.requests
      .createQueryBuilder('request')
      .select('request.status', 'status')
      .addSelect('COUNT(request.id)', 'jumlah')
      .where('request.status IN (:...statuses)', {
        statuses: BAUM_DASHBOARD_STATUSES,
      })
      .groupBy('request.status')
      .getRawMany<{ status: LoanRequestStatus; jumlah: string }>();

    const ringkasanStatus = this.buildStatusCounts(
      BAUM_DASHBOARD_STATUSES,
      rawCounts,
    );

    const [activeRequests, activeItems, notifikasiBelumDiketahui] =
      await Promise.all([
        this.requests.find({
          where: {
            status: In([
              LoanRequestStatus.DIVERIFIKASI_TU,
              LoanRequestStatus.DIPROSES_BAUM,
              LoanRequestStatus.DISETUJUI,
              LoanRequestStatus.DIKELUARKAN,
            ]),
          },
          order: { tanggalMulai: 'ASC', createdAt: 'DESC' },
        }),
        this.items.find({
          where: { isActive: true },
          order: { nama: 'ASC' },
        }),
        role === Role.KABIRO
          ? this.notifications.count({
              where: { recipientId: actorId, isAcknowledged: false },
            })
          : Promise.resolve(undefined),
      ]);

    const facilityRequests = activeRequests.filter(
      (req) =>
        req.status === LoanRequestStatus.DISETUJUI ||
        req.status === LoanRequestStatus.DIKELUARKAN,
    );
    const issuedRequests = facilityRequests.filter(
      (req) => req.status === LoanRequestStatus.DIKELUARKAN,
    );
    const overdueWaitingRequests = activeRequests
      .filter(
        (req) =>
          req.status === LoanRequestStatus.DIVERIFIKASI_TU ||
          req.status === LoanRequestStatus.DIPROSES_BAUM,
      )
      .filter((req) => evaluateLoanWaitSla(req).melewatiBatasWaktuTunggu);

    const [hydratedActive, hydratedIssued, hydratedOverdue] = await Promise.all([
      this.hydrateRequests(facilityRequests, false),
      this.hydrateRequests(issuedRequests, true),
      this.hydrateRequests(overdueWaitingRequests, true),
    ]);

    const saranaSedangDipakai = hydratedActive.map((req) => ({
      loanRequestId: req.id,
      status: req.status,
      tanggalMulai: req.tanggalMulai,
      durasiHari: req.durasiHari,
      unitKerja: req.unitKerja,
      ruang: req.ruang,
      laboratorium: req.laboratorium,
    }));
    const ruangSedangDipakai = saranaSedangDipakai.filter(
      (item) => item.ruang !== null,
    );
    const labSedangDipakai = saranaSedangDipakai.filter(
      (item) => item.laboratorium !== null,
    );

    const borrowedMap = new Map<
      string,
      {
        itemId: string;
        kode: string | null;
        nama: string | null;
        kategori: string | null;
        jumlahSedangDipinjam: number;
        requestIds: Set<string>;
      }
    >();
    for (const req of hydratedIssued) {
      for (const detail of req.barang) {
        const existing = borrowedMap.get(detail.itemId);
        if (existing) {
          existing.jumlahSedangDipinjam += detail.jumlah;
          existing.requestIds.add(req.id);
        } else {
          borrowedMap.set(detail.itemId, {
            itemId: detail.itemId,
            kode: detail.kode,
            nama: detail.nama,
            kategori: detail.kategori,
            jumlahSedangDipinjam: detail.jumlah,
            requestIds: new Set([req.id]),
          });
        }
      }
    }
    const barangSedangDipinjam = [...borrowedMap.values()].map((entry) => ({
      itemId: entry.itemId,
      kode: entry.kode,
      nama: entry.nama,
      kategori: entry.kategori,
      jumlahSedangDipinjam: entry.jumlahSedangDipinjam,
      jumlahPengajuan: entry.requestIds.size,
    }));

    const stokTerbaru = activeItems.map((item) => ({
      id: item.id,
      kode: item.kode,
      nama: item.nama,
      kategori: item.kategori,
      totalStok: item.totalStok,
      jumlahDipinjam: item.jumlahDipinjam,
      stokTersedia: item.totalStok - item.jumlahDipinjam,
    }));
    const totalUnitStok = stokTerbaru.reduce(
      (sum, item) => sum + item.totalStok,
      0,
    );
    const totalUnitDipinjam = stokTerbaru.reduce(
      (sum, item) => sum + item.jumlahDipinjam,
      0,
    );
    const totalUnitTersedia = stokTerbaru.reduce(
      (sum, item) => sum + item.stokTersedia,
      0,
    );
    const jumlahBarangStokHabis = stokTerbaru.filter(
      (item) => item.stokTersedia <= 0,
    ).length;

    return {
      role,
      ringkasanStatus,
      pengajuanDikeluarkan: hydratedIssued,
      saranaSedangDipakai,
      ruangSedangDipakai,
      labSedangDipakai,
      pengajuanMelewatiBatasWaktu: hydratedOverdue,
      jumlahMelewatiBatasWaktu: hydratedOverdue.length,
      barangSedangDipinjam,
      ringkasanStok: {
        totalJenisBarang: stokTerbaru.length,
        totalUnitStok,
        totalUnitDipinjam,
        totalUnitTersedia,
        jumlahBarangStokHabis,
        stokTerbaru,
      },
      ...(role === Role.KABIRO ? { notifikasiBelumDiketahui } : {}),
    };
  }

  private async getTuDashboard(actorId: string) {
    const actor = await this.users.findOne({
      where: { id: actorId },
      select: { id: true, role: true, fakultasId: true, isActive: true },
    });
    if (!actor || !actor.isActive || actor.role !== Role.TU || !actor.fakultasId) {
      throw new ForbiddenException(
        'Akun TU tidak memiliki cakupan fakultas yang valid.',
      );
    }
    const faculty = await this.faculties.findOne({
      where: { id: actor.fakultasId },
      select: { id: true, nama: true },
    });
    if (!faculty) {
      throw new ForbiddenException('Fakultas pada akun TU tidak terdaftar.');
    }

    const [rawCounts, tuActionableRequests] = await Promise.all([
      this.requests
        .createQueryBuilder('request')
        .innerJoin(User, 'student', 'student.id = request.userId')
        .select('request.status', 'status')
        .addSelect('COUNT(request.id)', 'jumlah')
        .where('student.fakultasId = :facultyId', { facultyId: faculty.id })
        .andWhere('student.role = :studentRole', {
          studentRole: Role.MAHASISWA,
        })
        .andWhere('request.status != :draftStatus', {
          draftStatus: LoanRequestStatus.DRAFT,
        })
        .groupBy('request.status')
        .getRawMany<{ status: LoanRequestStatus; jumlah: string }>(),
      this.requests
        .createQueryBuilder('request')
        .innerJoin(User, 'student', 'student.id = request.userId')
        .where('student.fakultasId = :facultyId', { facultyId: faculty.id })
        .andWhere('student.role = :studentRole', {
          studentRole: Role.MAHASISWA,
        })
        .andWhere('request.status IN (:...actionStatuses)', {
          actionStatuses: [
            LoanRequestStatus.DIAJUKAN,
            LoanRequestStatus.DIKELUARKAN,
          ],
        })
        .orderBy('request.tanggalMulai', 'ASC')
        .addOrderBy('request.createdAt', 'DESC')
        .getMany(),
    ]);

    const issuedRequests = tuActionableRequests.filter(
      (req) => req.status === LoanRequestStatus.DIKELUARKAN,
    );
    const overdueTuRequests = tuActionableRequests
      .filter((req) => req.status === LoanRequestStatus.DIAJUKAN)
      .filter((req) => evaluateLoanWaitSla(req).melewatiBatasWaktuTunggu);

    const ringkasanStatus = this.buildStatusCounts(
      TU_DASHBOARD_STATUSES,
      rawCounts,
    );
    const [pengajuanDikeluarkan, pengajuanMelewatiBatasWaktu] =
      await Promise.all([
        this.hydrateRequests(issuedRequests, true),
        this.hydrateRequests(overdueTuRequests, true),
      ]);

    return {
      role: Role.TU,
      fakultas: { id: faculty.id, nama: faculty.nama },
      menungguVerifikasiTu: ringkasanStatus[LoanRequestStatus.DIAJUKAN],
      jumlahMelewatiBatasWaktu: pengajuanMelewatiBatasWaktu.length,
      pengajuanMelewatiBatasWaktu,
      ringkasanStatus,
      pengajuanDikeluarkan,
    };
  }

  private async getStudentDashboard(actorId: string) {
    const [rawCounts, activeRequests] = await Promise.all([
      this.requests
        .createQueryBuilder('request')
        .select('request.status', 'status')
        .addSelect('COUNT(request.id)', 'jumlah')
        .where('request.userId = :actorId', { actorId })
        .groupBy('request.status')
        .getRawMany<{ status: LoanRequestStatus; jumlah: string }>(),
      this.requests.find({
        where: {
          userId: actorId,
          status: In(STUDENT_ACTIVE_STATUSES),
        },
        order: { tanggalMulai: 'ASC', createdAt: 'DESC' },
      }),
    ]);

    const ringkasanStatus = this.buildStatusCounts(
      Object.values(LoanRequestStatus),
      rawCounts,
    );
    const pengajuanAktif = await this.hydrateRequests(activeRequests, false);

    return {
      role: Role.MAHASISWA,
      ringkasanStatus,
      pengajuanAktif,
    };
  }

  private buildStatusCounts(
    statuses: LoanRequestStatus[],
    rawCounts: Array<{ status: LoanRequestStatus; jumlah: string }>,
  ): Record<LoanRequestStatus, number> {
    const result = {} as Record<LoanRequestStatus, number>;
    for (const status of statuses) {
      result[status] = 0;
    }
    for (const row of rawCounts) {
      if (row.status in result) {
        result[row.status] = Number(row.jumlah);
      }
    }
    return result;
  }

  private async hydrateRequests(
    requests: LoanRequest[],
    includeBorrower: boolean,
  ) {
    if (!requests.length) {
      return [];
    }

    const requestIds = requests.map((req) => req.id);
    const roomIds = [
      ...new Set(
        requests
          .map((req) => req.roomId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const labIds = [
      ...new Set(
        requests
          .map((req) => req.labId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const studentIds = includeBorrower
      ? [...new Set(requests.map((req) => req.userId))]
      : [];

    const [details, roomRows, labRows, studentRows] = await Promise.all([
      this.requestItems.find({ where: { loanRequestId: In(requestIds) } }),
      roomIds.length
        ? this.rooms.find({
            where: { id: In(roomIds) },
            select: { id: true, kode: true, lantai: true, nomor: true },
          })
        : Promise.resolve([]),
      labIds.length
        ? this.labs.find({
            where: { id: In(labIds) },
            select: { id: true, kode: true, nama: true, pengelola: true },
          })
        : Promise.resolve([]),
      studentIds.length
        ? this.users.find({
            where: { id: In(studentIds) },
            select: { id: true, namaLengkap: true, nim: true, fakultasId: true },
          })
        : Promise.resolve([]),
    ]);

    const itemIds = [...new Set(details.map((detail) => detail.itemId))];
    const facultyIds = [
      ...new Set(
        studentRows
          .map((student) => student.fakultasId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    const [itemRows, facultyRows] = await Promise.all([
      itemIds.length
        ? this.items.find({
            where: { id: In(itemIds) },
            select: { id: true, kode: true, nama: true, kategori: true },
          })
        : Promise.resolve([]),
      facultyIds.length
        ? this.faculties.find({
            where: { id: In(facultyIds) },
            select: { id: true, nama: true },
          })
        : Promise.resolve([]),
    ]);

    const detailsByRequest = new Map<string, LoanRequestItem[]>();
    for (const detail of details) {
      detailsByRequest.set(detail.loanRequestId, [
        ...(detailsByRequest.get(detail.loanRequestId) ?? []),
        detail,
      ]);
    }
    const roomsById = new Map(roomRows.map((room) => [room.id, room]));
    const labsById = new Map(labRows.map((lab) => [lab.id, lab]));
    const itemsById = new Map(itemRows.map((item) => [item.id, item]));
    const studentsById = new Map(
      studentRows.map((student) => [student.id, student]),
    );
    const facultiesById = new Map(
      facultyRows.map((faculty) => [faculty.id, faculty]),
    );

    return requests.map((req) => {
      const room = req.roomId ? roomsById.get(req.roomId) ?? null : null;
      const lab = req.labId ? labsById.get(req.labId) ?? null : null;
      const student = includeBorrower ? studentsById.get(req.userId) : undefined;
      return {
        id: req.id,
        status: req.status,
        tanggalMulai: req.tanggalMulai,
        durasiHari: req.durasiHari,
        keperluan: req.keperluan,
        unitKerja: req.unitKerja,
        ...evaluateLoanWaitSla(req),
        ...(includeBorrower
          ? {
              peminjam: student
                ? {
                    id: student.id,
                    namaLengkap: student.namaLengkap,
                    nim: student.nim,
                    namaFakultas: student.fakultasId
                      ? facultiesById.get(student.fakultasId)?.nama ?? null
                      : null,
                  }
                : null,
            }
          : {}),
        ruang: room
          ? {
              id: room.id,
              kode: room.kode,
              lantai: room.lantai,
              nomor: room.nomor,
            }
          : null,
        laboratorium: lab
          ? {
              id: lab.id,
              kode: lab.kode,
              nama: lab.nama,
              pengelola: lab.pengelola,
            }
          : null,
        barang: (detailsByRequest.get(req.id) ?? []).map((detail) => {
          const item = itemsById.get(detail.itemId);
          return {
            itemId: detail.itemId,
            kode: item?.kode ?? null,
            nama: item?.nama ?? null,
            kategori: item?.kategori ?? null,
            jumlah: detail.jumlah,
          };
        }),
      };
    });
  }
}
