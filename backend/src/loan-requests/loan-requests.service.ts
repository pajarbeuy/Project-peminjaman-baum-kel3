import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository, In } from 'typeorm';
import { createReadStream } from 'node:fs';
import { stat, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { LoanRequest } from './entities/loan-request.entity';
import { LoanRequestItem } from './entities/loan-request-item.entity';
import { CreateLoanRequestDto } from './dto/create-loan-request.dto';
import { BAUM_VISIBLE_STATUSES } from './dto/list-baum-loan-requests-query.dto';
import { LoanRequestStatus } from '../common/enums/loan-request-status.enum';
import { LoanDocumentType } from '../common/enums/loan-document-type.enum';
import { LoanDocument } from './entities/loan-document.entity';
import { Role } from '../common/enums/role.enum';
import { Item } from '../items/entities/item.entity';
import { Room } from '../rooms/entities/room.entity';
import { Lab } from '../labs/entities/lab.entity';
import type { UploadedDocumentFile } from '../common/interfaces/uploaded-file.interface';
import { StockMovement } from '../stock/entities/stock-movement.entity';
import { StockMovementType } from '../common/enums/stock-movement-type.enum';
import { LoanRequestStatusHistory } from './entities/loan-request-status-history.entity';
import { User } from '../users/entities/user.entity';
import { Faculty } from '../faculties/entities/faculty.entity';
import { Program } from '../programs/entities/program.entity';

const BAUM_NON_REJECTED_STATUSES = [
  LoanRequestStatus.DIVERIFIKASI_TU,
  LoanRequestStatus.DIPROSES_BAUM,
  LoanRequestStatus.DISETUJUI,
  LoanRequestStatus.DIKELUARKAN,
  LoanRequestStatus.SELESAI,
];

@Injectable()
export class LoanRequestsService {
  constructor(
    @InjectRepository(LoanRequest) private readonly requests: Repository<LoanRequest>,
    @InjectRepository(LoanRequestItem) private readonly requestItems: Repository<LoanRequestItem>,
    @InjectRepository(LoanDocument) private readonly documents: Repository<LoanDocument>,
    @InjectRepository(StockMovement) private readonly movements: Repository<StockMovement>,
    @InjectRepository(Item) private readonly items: Repository<Item>,
    @InjectRepository(Room) private readonly rooms: Repository<Room>,
    @InjectRepository(Lab) private readonly labs: Repository<Lab>,
    @InjectRepository(LoanRequestStatusHistory) private readonly statusHistories: Repository<LoanRequestStatusHistory>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Faculty) private readonly faculties: Repository<Faculty>,
    @InjectRepository(Program) private readonly programs: Repository<Program>,
  ) {}

  async create(userId: string, dto: CreateLoanRequestDto, role: Role): Promise<LoanRequest> {
    if (role !== Role.MAHASISWA) throw new ForbiddenException('Hanya mahasiswa yang dapat membuat pengajuan peminjaman.');
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const start = new Date(`${dto.tanggalMulai}T00:00:00`);
    const days = Math.floor((start.getTime() - today.getTime()) / 86400000);
    if (days < 7) throw new BadRequestException('Tanggal peminjaman harus minimal H-7.');
    if ((dto.roomId ? 1 : 0) + (dto.labId ? 1 : 0) !== 1) throw new BadRequestException('Pilih tepat satu ruang atau laboratorium.');
    if (!dto.items?.length) throw new BadRequestException('Minimal satu barang harus diajukan.');
    if (dto.roomId && !(await this.rooms.findOne({ where: { id: dto.roomId, isActive: true } }))) throw new NotFoundException('Ruang tidak ditemukan.');
    if (dto.labId && !(await this.labs.findOne({ where: { id: dto.labId, isActive: true } }))) throw new NotFoundException('Laboratorium tidak ditemukan.');
    const end = new Date(start); end.setDate(end.getDate() + dto.durasiHari);
    const active = [LoanRequestStatus.DIAJUKAN, LoanRequestStatus.DIVERIFIKASI_TU, LoanRequestStatus.DIPROSES_BAUM, LoanRequestStatus.DISETUJUI, LoanRequestStatus.DIKELUARKAN];
    const existing = await this.requests.createQueryBuilder('request')
      .where('request.status IN (:...statuses)', { statuses: active })
      .andWhere(dto.roomId ? 'request.roomId = :resourceId' : 'request.labId = :resourceId', { resourceId: dto.roomId ?? dto.labId })
      .andWhere('request.tanggalMulai < :endDate', { endDate: end.toISOString().slice(0, 10) })
      .andWhere('DATE_ADD(request.tanggalMulai, INTERVAL request.durasiHari DAY) > :startDate', { startDate: dto.tanggalMulai })
      .getOne();
    if (existing) throw new ConflictException('Ruang atau laboratorium tidak tersedia pada tanggal tersebut.');
    const ids = dto.items.map((item) => item.itemId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Barang tidak boleh duplikat dalam satu pengajuan.');
    const dbItems = await this.items.find({ where: { id: In(ids), isActive: true } });
    if (dbItems.length !== ids.length) throw new NotFoundException('Salah satu barang tidak ditemukan.');
    for (const requested of dto.items) {
      const item = dbItems.find((candidate) => candidate.id === requested.itemId)!;
      if (requested.jumlah > item.totalStok - item.jumlahDipinjam) throw new ConflictException(`Stok barang ${item.nama} tidak mencukupi.`);
    }
    const request = await this.requests.manager.transaction(async (manager) => {
      const lockedItems = await manager.getRepository(Item).createQueryBuilder('item').where('item.id IN (:...ids)', { ids }).andWhere('item.isActive = 1').setLock('pessimistic_write').getMany();
      for (const requested of dto.items) {
        const item = lockedItems.find((candidate) => candidate.id === requested.itemId);
        if (!item || requested.jumlah > item.totalStok - item.jumlahDipinjam) throw new ConflictException(`Stok barang ${item?.nama ?? requested.itemId} tidak mencukupi.`);
      }
      const created = await manager.getRepository(LoanRequest).save(manager.getRepository(LoanRequest).create({
        userId,
        tanggalMulai: dto.tanggalMulai,
        durasiHari: dto.durasiHari,
        keperluan: dto.keperluan,
        unitKerja: dto.unitKerja,
        penanggungJawab: dto.penanggungJawab,
        kontakPeminjam: dto.kontakPeminjam,
        roomId: dto.roomId ?? null,
        labId: dto.labId ?? null,
        status: LoanRequestStatus.DRAFT,
        rejectionReason: null,
      }));
      await manager.getRepository(LoanRequestItem).save(dto.items.map((item) => manager.getRepository(LoanRequestItem).create({ loanRequestId: created.id, itemId: item.itemId, jumlah: item.jumlah })));
      await this.recordStatus(manager, created, null, LoanRequestStatus.DRAFT, userId, role, null);
      return created;
    });
    return request;
  }

  async findMine(userId: string): Promise<LoanRequest[]> {
    return this.requests.find({ where: { userId }, order: { createdAt: 'DESC' } });
  }

  async findTuFacultyRequests(actorId: string) {
    const facultyId = await this.getTuFaculty(actorId, this.users);
    const requests = await this.requests.createQueryBuilder('request')
      .innerJoin(User, 'student', 'student.id = request.userId')
      .where('student.fakultasId = :facultyId', { facultyId })
      .andWhere('student.role = :studentRole', { studentRole: Role.MAHASISWA })
      .andWhere('request.status != :draftStatus', { draftStatus: LoanRequestStatus.DRAFT })
      .orderBy('request.createdAt', 'DESC')
      .getMany();
    return this.hydrateLoanRequests(requests);
  }

  async findTuFacultyRequestById(requestId: string, actorId: string) {
    const request = await this.requests.findOne({ where: { id: requestId } });
    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan.');
    await this.assertTuRequestScope(request, actorId, this.users);
    if (request.status === LoanRequestStatus.DRAFT) {
      throw new ForbiddenException('Pengajuan masih berstatus draft dan belum diajukan ke TU.');
    }
    const [hydrated] = await this.hydrateLoanRequests([request]);
    const riwayatStatus = await this.getStatusHistoryWithActorNames(requestId);
    return { ...hydrated, riwayatStatus };
  }

  async findBaumRequests(status?: LoanRequestStatus) {
    if (status && !(BAUM_VISIBLE_STATUSES as readonly LoanRequestStatus[]).includes(status)) {
      throw new BadRequestException('Filter status tidak valid untuk antrean BAUM.');
    }

    const qb = this.requests.createQueryBuilder('request');
    const rejectedHistoryExists =
      'EXISTS (SELECT 1 FROM loan_request_status_history h WHERE h.loanRequestId = request.id AND (h.toStatus = :verifiedStatus OR h.actorRole IN (:...baumRejectRoles)))';

    if (status === LoanRequestStatus.DITOLAK) {
      qb.where('request.status = :rejectedStatus', { rejectedStatus: LoanRequestStatus.DITOLAK })
        .andWhere(rejectedHistoryExists, {
          verifiedStatus: LoanRequestStatus.DIVERIFIKASI_TU,
          baumRejectRoles: [Role.BAUM_STAFF, Role.KABAG_UMUM],
        });
    } else if (status) {
      qb.where('request.status = :status', { status });
    } else {
      qb.where(
        `(request.status IN (:...baumStatuses) OR (request.status = :rejectedStatus AND ${rejectedHistoryExists}))`,
        {
          baumStatuses: BAUM_NON_REJECTED_STATUSES,
          rejectedStatus: LoanRequestStatus.DITOLAK,
          verifiedStatus: LoanRequestStatus.DIVERIFIKASI_TU,
          baumRejectRoles: [Role.BAUM_STAFF, Role.KABAG_UMUM],
        },
      );
    }

    const requests = await qb.orderBy('request.createdAt', 'DESC').getMany();
    return this.hydrateLoanRequests(requests);
  }

  async findBaumRequestById(requestId: string) {
    const request = await this.requests.findOne({ where: { id: requestId } });
    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan.');
    await this.assertBaumRequestScope(request);
    const [hydrated] = await this.hydrateLoanRequests([request]);
    const riwayatStatus = await this.getStatusHistoryWithActorNames(requestId);
    return { ...hydrated, riwayatStatus };
  }

  async statusHistoryForTu(requestId: string, actorId: string): Promise<LoanRequestStatusHistory[]> {
    const request = await this.requests.findOne({ where: { id: requestId } });
    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan.');
    await this.assertTuRequestScope(request, actorId, this.users);
    return this.getStatusHistoryWithActorNames(requestId);
  }

  async statusHistoryForBaum(requestId: string): Promise<LoanRequestStatusHistory[]> {
    const request = await this.requests.findOne({ where: { id: requestId } });
    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan.');
    await this.assertBaumRequestScope(request);
    return this.getStatusHistoryWithActorNames(requestId);
  }

  async documentForTu(requestId: string, documentId: string, actorId: string) {
    const request = await this.requests.findOne({ where: { id: requestId } });
    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan.');
    await this.assertTuRequestScope(request, actorId, this.users);
    return this.readPrivateDocument(requestId, documentId);
  }

  async documentForBaum(requestId: string, documentId: string) {
    const request = await this.requests.findOne({ where: { id: requestId } });
    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan.');
    await this.assertBaumRequestScope(request);
    return this.readPrivateDocument(requestId, documentId);
  }

  async addDocument(userId: string, role: Role, requestId: string, jenis: string, file: UploadedDocumentFile): Promise<LoanDocument> {
    if (role !== Role.MAHASISWA) throw new ForbiddenException('Hanya mahasiswa yang dapat mengunggah dokumen pengajuan.');
    const request = await this.requests.findOne({ where: { id: requestId, userId } });
    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan.');
    if (!Object.values(LoanDocumentType).includes(jenis as LoanDocumentType)) throw new BadRequestException('Jenis dokumen tidak valid.');
    const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!allowed.includes(file.mimetype)) throw new BadRequestException('Format dokumen tidak didukung.');
    const maxBytes = Number(process.env.UPLOAD_MAX_BYTES ?? 10 * 1024 * 1024);
    if (file.size > maxBytes) throw new BadRequestException('Ukuran dokumen melebihi batas konfigurasi.');
    const relativePath = join('storage', 'private', 'documents', `${randomUUID()}`);
    const absolutePath = join(process.cwd(), relativePath);
    await mkdir(join(process.cwd(), 'storage', 'private', 'documents'), { recursive: true });
    await writeFile(absolutePath, file.buffer);
    return this.documents.save(this.documents.create({ loanRequestId: requestId, jenis: jenis as LoanDocumentType, namaAsli: file.originalname, mimeType: file.mimetype, ukuran: file.size, storagePath: relativePath }));
  }

  async submit(userId: string, requestId: string, role: Role): Promise<LoanRequest> {
    if (role !== Role.MAHASISWA) throw new ForbiddenException('Hanya mahasiswa yang dapat mengirim pengajuan peminjaman.');
    const request = await this.requests.findOne({ where: { id: requestId, userId } });
    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan.');
    if (request.status !== LoanRequestStatus.DRAFT) throw new ConflictException('Pengajuan sudah dikirim atau tidak dapat dikirim ulang.');

    const student = await this.users.findOne({
      where: { id: userId },
      select: { id: true, role: true, isActive: true, namaLengkap: true, nim: true, fakultasId: true },
    });
    if (!student || !student.isActive || student.role !== Role.MAHASISWA || !student.namaLengkap?.trim() || !student.nim?.trim() || !student.fakultasId) {
      throw new BadRequestException('Data identitas peminjam belum lengkap atau tidak aktif sehingga pengajuan tidak dapat diteruskan ke TU.');
    }
    if (!(await this.faculties.findOne({ where: { id: student.fakultasId } }))) {
      throw new BadRequestException('Fakultas peminjam tidak terdaftar sehingga pengajuan tidak dapat diteruskan ke TU.');
    }

    const documents = await this.documents.find({ where: { loanRequestId: requestId } });
    const types = new Set(documents.map((document) => document.jenis));
    if (!types.has(LoanDocumentType.SURAT_BIDANG_3) || !types.has(LoanDocumentType.BIODATA_ORMAWA) || !types.has(LoanDocumentType.KTM)) {
      throw new BadRequestException('Dokumen wajib belum lengkap.');
    }

    return this.requests.manager.transaction(async (manager) => {
      const lockedRequest = await manager.getRepository(LoanRequest).createQueryBuilder('request').where('request.id = :requestId AND request.userId = :userId', { requestId, userId }).setLock('pessimistic_write').getOne();
      if (!lockedRequest) throw new NotFoundException('Pengajuan tidak ditemukan.');
      if (lockedRequest.status !== LoanRequestStatus.DRAFT) throw new ConflictException('Pengajuan sudah dikirim atau tidak dapat dikirim ulang.');
      const previousStatus = lockedRequest.status;
      lockedRequest.status = LoanRequestStatus.DIAJUKAN;
      const saved = await manager.getRepository(LoanRequest).save(lockedRequest);
      await this.recordStatus(manager, saved, previousStatus, saved.status, userId, role, null);
      return saved;
    });
  }

  async transition(requestId: string, actorId: string, role: Role, action: 'verify' | 'process' | 'approve' | 'reject', reason?: string): Promise<LoanRequest> {
    return this.requests.manager.transaction(async (manager) => {
      const request = await manager.getRepository(LoanRequest).createQueryBuilder('request').where('request.id = :requestId', { requestId }).setLock('pessimistic_write').getOne();
      if (!request) throw new NotFoundException('Pengajuan tidak ditemukan.');

      const userRepository = manager.getRepository(User);
      if (role === Role.TU && (action === 'verify' || action === 'reject')) {
        const student = await this.assertTuRequestScope(request, actorId, userRepository);
        if (request.status !== LoanRequestStatus.DIAJUKAN) throw new ConflictException('TU hanya dapat memeriksa pengajuan yang menunggu verifikasi.');
        if (action === 'verify') {
          if (!student.isActive || !student.namaLengkap?.trim() || !student.nim?.trim() || student.role !== Role.MAHASISWA || !student.fakultasId) {
            throw new BadRequestException('Data identitas peminjam belum lengkap, tidak aktif, atau tidak valid.');
          }
          const docs = await manager.getRepository(LoanDocument).find({ where: { loanRequestId: requestId } });
          const docTypes = new Set(docs.map((document) => document.jenis));
          if (!docTypes.has(LoanDocumentType.SURAT_BIDANG_3) || !docTypes.has(LoanDocumentType.BIODATA_ORMAWA) || !docTypes.has(LoanDocumentType.KTM)) {
            throw new BadRequestException('Berkas wajib belum lengkap untuk verifikasi TU.');
          }
        }
      }

      const previousStatus = request.status;
      let auditReason: string | null = null;
      if (action === 'reject') {
        if (![Role.TU, Role.BAUM_STAFF, Role.KABAG_UMUM].includes(role)) {
          throw new ForbiddenException('Role ini tidak memiliki izin untuk menolak pengajuan.');
        }
        if (!reason?.trim()) throw new BadRequestException('Alasan penolakan wajib diisi.');
        if (role === Role.BAUM_STAFF && ![LoanRequestStatus.DIVERIFIKASI_TU, LoanRequestStatus.DIPROSES_BAUM].includes(request.status)) {
          throw new ConflictException('BAUM hanya dapat menolak pengajuan yang sudah diverifikasi TU atau sedang diproses.');
        }
        if (role === Role.KABAG_UMUM && request.status !== LoanRequestStatus.DIPROSES_BAUM) {
          throw new ConflictException('Kabag Umum hanya dapat menolak pengajuan yang sedang diproses BAUM.');
        }
        request.status = LoanRequestStatus.DITOLAK;
        request.rejectionReason = reason.trim();
        auditReason = request.rejectionReason;
      } else if (action === 'verify' && role === Role.TU && request.status === LoanRequestStatus.DIAJUKAN) {
        request.status = LoanRequestStatus.DIVERIFIKASI_TU;
      } else if (action === 'process' && role === Role.BAUM_STAFF && request.status === LoanRequestStatus.DIVERIFIKASI_TU) {
        request.status = LoanRequestStatus.DIPROSES_BAUM;
      } else if (action === 'approve' && [Role.BAUM_STAFF, Role.KABAG_UMUM].includes(role) && request.status === LoanRequestStatus.DIPROSES_BAUM) {
        request.status = LoanRequestStatus.DISETUJUI;
      } else {
        throw new ConflictException('Transisi status atau role tidak valid.');
      }

      const saved = await manager.getRepository(LoanRequest).save(request);
      await this.recordStatus(manager, saved, previousStatus, saved.status, actorId, role, auditReason);
      return saved;
    });
  }

  async handover(requestId: string, actorId: string): Promise<LoanRequest> {
    return this.moveStock(requestId, actorId, StockMovementType.KELUAR);
  }

  async returnItems(requestId: string, actorId: string): Promise<LoanRequest> {
    return this.moveStock(requestId, actorId, StockMovementType.KEMBALI);
  }

  private async moveStock(requestId: string, actorId: string, type: StockMovementType): Promise<LoanRequest> {
    return this.requests.manager.transaction(async (manager) => {
      const request = await manager.getRepository(LoanRequest).createQueryBuilder('request').where('request.id = :requestId', { requestId }).setLock('pessimistic_write').getOne();
      if (!request || (type === StockMovementType.KELUAR ? request.status !== LoanRequestStatus.DISETUJUI : request.status !== LoanRequestStatus.DIKELUARKAN)) {
        throw new ConflictException('Status pengajuan tidak sesuai untuk operasi stok.');
      }
      const previousStatus = request.status;
      const details = await manager.getRepository(LoanRequestItem).find({ where: { loanRequestId: requestId } });
      for (const detail of details) {
        if (await manager.getRepository(StockMovement).findOne({ where: { loanRequestId: requestId, itemId: detail.itemId, jenis: type } })) {
          throw new ConflictException('Pergerakan stok ini sudah dicatat.');
        }
        const item = await manager.getRepository(Item).createQueryBuilder('item').where('item.id = :id', { id: detail.itemId }).setLock('pessimistic_write').getOne();
        if (!item) throw new NotFoundException('Barang tidak ditemukan.');
        if (type === StockMovementType.KELUAR) {
          if (item.totalStok - item.jumlahDipinjam < detail.jumlah) throw new ConflictException(`Stok ${item.nama} tidak mencukupi.`);
          item.jumlahDipinjam += detail.jumlah;
        } else {
          if (item.jumlahDipinjam < detail.jumlah) throw new ConflictException(`Jumlah stok keluar ${item.nama} tidak konsisten.`);
          item.jumlahDipinjam -= detail.jumlah;
        }
        await manager.getRepository(Item).save(item);
        await manager.getRepository(StockMovement).save(manager.getRepository(StockMovement).create({ itemId: detail.itemId, loanRequestId: requestId, jenis: type, jumlah: detail.jumlah, actorId, kondisi: null }));
      }
      request.status = type === StockMovementType.KELUAR ? LoanRequestStatus.DIKELUARKAN : LoanRequestStatus.SELESAI;
      const saved = await manager.getRepository(LoanRequest).save(request);
      await this.recordStatus(manager, saved, previousStatus, saved.status, actorId, Role.BAUM_STAFF, null);
      return saved;
    });
  }

  private async hydrateLoanRequests(requests: LoanRequest[]) {
    if (!requests.length) return [];

    const requestIds = requests.map((request) => request.id);
    const studentIds = [...new Set(requests.map((request) => request.userId))];
    const roomIds = [...new Set(requests.map((request) => request.roomId).filter((id): id is string => Boolean(id)))];
    const labIds = [...new Set(requests.map((request) => request.labId).filter((id): id is string => Boolean(id)))];

    const [documents, students, requestItems, roomRows, labRows] = await Promise.all([
      this.documents.find({ where: { loanRequestId: In(requestIds) }, order: { createdAt: 'ASC' } }),
      this.users.find({
        where: { id: In(studentIds) },
        select: { id: true, email: true, namaLengkap: true, role: true, nim: true, fakultasId: true, programId: true, isActive: true },
      }),
      this.requestItems.find({ where: { loanRequestId: In(requestIds) } }),
      roomIds.length ? this.rooms.find({ where: { id: In(roomIds) }, select: { id: true, kode: true, lantai: true, nomor: true } }) : Promise.resolve([]),
      labIds.length ? this.labs.find({ where: { id: In(labIds) }, select: { id: true, kode: true, nama: true, pengelola: true } }) : Promise.resolve([]),
    ]);

    const itemIds = [...new Set(requestItems.map((detail) => detail.itemId))];
    const facultyIds = [...new Set(students.map((student) => student.fakultasId).filter((id): id is string => Boolean(id)))];
    const programIds = [...new Set(students.map((student) => student.programId).filter((id): id is string => Boolean(id)))];

    const [itemRows, facultyRows, programRows] = await Promise.all([
      itemIds.length ? this.items.find({ where: { id: In(itemIds) }, select: { id: true, kode: true, nama: true, kategori: true } }) : Promise.resolve([]),
      facultyIds.length ? this.faculties.find({ where: { id: In(facultyIds) }, select: { id: true, nama: true } }) : Promise.resolve([]),
      programIds.length ? this.programs.find({ where: { id: In(programIds) }, select: { id: true, nama: true } }) : Promise.resolve([]),
    ]);

    const docsByRequest = new Map<string, LoanDocument[]>();
    const detailsByRequest = new Map<string, LoanRequestItem[]>();
    for (const document of documents) docsByRequest.set(document.loanRequestId, [...(docsByRequest.get(document.loanRequestId) ?? []), document]);
    for (const detail of requestItems) detailsByRequest.set(detail.loanRequestId, [...(detailsByRequest.get(detail.loanRequestId) ?? []), detail]);

    const studentsById = new Map(students.map((student) => [student.id, student]));
    const itemsById = new Map(itemRows.map((item) => [item.id, item]));
    const roomsById = new Map(roomRows.map((room) => [room.id, room]));
    const labsById = new Map(labRows.map((lab) => [lab.id, lab]));
    const facultiesById = new Map(facultyRows.map((faculty) => [faculty.id, faculty]));
    const programsById = new Map(programRows.map((program) => [program.id, program]));

    return requests.map((request) => {
      const student = studentsById.get(request.userId);
      const requestDocuments = docsByRequest.get(request.id) ?? [];
      const documentTypes = new Set(requestDocuments.map((document) => document.jenis));
      const room = request.roomId ? roomsById.get(request.roomId) ?? null : null;
      const lab = request.labId ? labsById.get(request.labId) ?? null : null;
      return {
        ...request,
        peminjam: student
          ? {
              id: student.id,
              namaLengkap: student.namaLengkap,
              email: student.email,
              nim: student.nim,
              fakultasId: student.fakultasId,
              namaFakultas: student.fakultasId ? facultiesById.get(student.fakultasId)?.nama ?? null : null,
              programId: student.programId,
              namaProgram: student.programId ? programsById.get(student.programId)?.nama ?? null : null,
              akunAktif: student.isActive,
            }
          : null,
        ruang: room ? { id: room.id, kode: room.kode, lantai: room.lantai, nomor: room.nomor } : null,
        laboratorium: lab ? { id: lab.id, kode: lab.kode, nama: lab.nama, pengelola: lab.pengelola } : null,
        kelengkapanBerkas: {
          suratBidang3: documentTypes.has(LoanDocumentType.SURAT_BIDANG_3),
          biodata: documentTypes.has(LoanDocumentType.BIODATA_ORMAWA),
          ktm: documentTypes.has(LoanDocumentType.KTM),
        },
        dokumen: requestDocuments.map(({ id, jenis, namaAsli, mimeType, ukuran, createdAt }) => ({ id, jenis, namaAsli, mimeType, ukuran, createdAt })),
        barang: (detailsByRequest.get(request.id) ?? []).map((detail) => {
          const item = itemsById.get(detail.itemId);
          return {
            itemId: detail.itemId,
            nama: item?.nama ?? null,
            kode: item?.kode ?? null,
            kategori: item?.kategori ?? null,
            jumlah: detail.jumlah,
          };
        }),
      };
    });
  }

  private async getStatusHistoryWithActorNames(requestId: string): Promise<LoanRequestStatusHistory[]> {
    const history = await this.statusHistories.find({ where: { loanRequestId: requestId }, order: { createdAt: 'ASC' } });
    const actorIds = [...new Set(history.map((entry) => entry.actorId))];
    if (!actorIds.length) return [];
    const actors = await this.users.find({ where: { id: In(actorIds) }, select: { id: true, namaLengkap: true } });
    const actorNames = new Map(actors.map((actor) => [actor.id, actor.namaLengkap]));
    return history.map((entry) => ({ ...entry, actorName: actorNames.get(entry.actorId) ?? null })) as LoanRequestStatusHistory[];
  }

  private async readPrivateDocument(requestId: string, documentId: string) {
    const document = await this.documents.findOne({ where: { id: documentId, loanRequestId: requestId } });
    if (!document) throw new NotFoundException('Dokumen tidak ditemukan.');
    const storageRoot = resolve(process.cwd(), 'storage', 'private', 'documents');
    const filePath = resolve(process.cwd(), document.storagePath);
    if (!filePath.startsWith(`${storageRoot}${sep}`)) throw new ForbiddenException('Lokasi dokumen tidak valid.');
    try {
      const fileStat = await stat(filePath);
      if (!fileStat.isFile()) throw new NotFoundException('File dokumen tidak ditemukan.');
    } catch {
      throw new NotFoundException('File dokumen tidak ditemukan.');
    }
    return { stream: createReadStream(filePath), mimeType: document.mimeType, filename: document.namaAsli };
  }

  private async assertBaumRequestScope(request: LoanRequest): Promise<void> {
    if (BAUM_NON_REJECTED_STATUSES.includes(request.status)) return;
    if (request.status === LoanRequestStatus.DITOLAK) {
      const history = await this.statusHistories.find({ where: { loanRequestId: request.id } });
      const reachedBaum = history.some(
        (entry) =>
          entry.toStatus === LoanRequestStatus.DIVERIFIKASI_TU ||
          entry.actorRole === Role.BAUM_STAFF ||
          entry.actorRole === Role.KABAG_UMUM,
      );
      if (reachedBaum) return;
    }
    throw new ForbiddenException('Pengajuan belum diverifikasi oleh TU.');
  }

  private async getTuFaculty(actorId: string, users: Repository<User>): Promise<string> {
    const actor = await users.findOne({ where: { id: actorId }, select: { id: true, role: true, fakultasId: true, isActive: true } });
    if (!actor || !actor.isActive || actor.role !== Role.TU || !actor.fakultasId) throw new ForbiddenException('Akun TU tidak memiliki cakupan fakultas yang valid.');
    if (!(await this.faculties.findOne({ where: { id: actor.fakultasId } }))) throw new ForbiddenException('Fakultas pada akun TU tidak terdaftar.');
    return actor.fakultasId;
  }

  private async assertTuRequestScope(request: LoanRequest, actorId: string, users: Repository<User>): Promise<User> {
    const facultyId = await this.getTuFaculty(actorId, users);
    const student = await users.findOne({ where: { id: request.userId }, select: { id: true, role: true, fakultasId: true, nim: true, namaLengkap: true, email: true, programId: true, isActive: true } });
    if (!student || student.role !== Role.MAHASISWA || student.fakultasId !== facultyId) throw new ForbiddenException('TU tidak dapat mengakses pengajuan dari fakultas lain.');
    return student;
  }

  private async recordStatus(manager: EntityManager, request: LoanRequest, fromStatus: LoanRequestStatus | null, toStatus: LoanRequestStatus, actorId: string, actorRole: Role, reason: string | null): Promise<void> {
    await manager.getRepository(LoanRequestStatusHistory).save(manager.getRepository(LoanRequestStatusHistory).create({ loanRequestId: request.id, fromStatus, toStatus, actorId, actorRole, reason }));
  }
}
