import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository, In } from 'typeorm';
import { createReadStream } from 'node:fs';
import { stat, mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { LoanRequest } from './entities/loan-request.entity';
import { LoanRequestItem } from './entities/loan-request-item.entity';
import { CreateLoanRequestDto } from './dto/create-loan-request.dto';
import { UpdateLoanRequestDto } from './dto/update-loan-request.dto';
import { BAUM_VISIBLE_STATUSES } from './dto/list-baum-loan-requests-query.dto';
import { TuDecision, TuDecisionDto } from './dto/tu-decision.dto';
import { BaumDecision, BaumDecisionDto } from './dto/baum-decision.dto';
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
import { NotificationsService } from '../notifications/notifications.service';
import { ApprovalLetterPdfService } from './approval-letter-pdf.service';
import { evaluateLoanWaitSla } from '../common/utils/loan-wait-sla.util';

const BAUM_NON_REJECTED_STATUSES = [
  LoanRequestStatus.DIVERIFIKASI_TU,
  LoanRequestStatus.DIPROSES_BAUM,
  LoanRequestStatus.DISETUJUI,
  LoanRequestStatus.DIKELUARKAN,
  LoanRequestStatus.SELESAI,
];

const RESERVATION_ACTIVE_STATUSES = [
  LoanRequestStatus.DIAJUKAN,
  LoanRequestStatus.DIVERIFIKASI_TU,
  LoanRequestStatus.DIPROSES_BAUM,
  LoanRequestStatus.DISETUJUI,
];

@Injectable()
export class LoanRequestsService {
  private readonly logger = new Logger(LoanRequestsService.name);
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
    private readonly notificationsService: NotificationsService,
    private readonly approvalLetterPdfService: ApprovalLetterPdfService,
  ) {}

  async create(userId: string, dto: CreateLoanRequestDto, role: Role): Promise<LoanRequest> {
    if (role !== Role.MAHASISWA) throw new ForbiddenException('Hanya mahasiswa yang dapat membuat pengajuan peminjaman.');
    this.assertMinimumAdvanceDaysWib(dto.tanggalMulai);
    if ((dto.roomId ? 1 : 0) + (dto.labId ? 1 : 0) !== 1) throw new BadRequestException('Pilih tepat satu ruang atau laboratorium.');
    if (!dto.items?.length) throw new BadRequestException('Minimal satu barang harus diajukan.');
    if (dto.roomId && !(await this.rooms.findOne({ where: { id: dto.roomId, isActive: true } }))) throw new NotFoundException('Ruang tidak ditemukan.');
    if (dto.labId && !(await this.labs.findOne({ where: { id: dto.labId, isActive: true } }))) throw new NotFoundException('Laboratorium tidak ditemukan.');
    const ids = dto.items.map((item) => item.itemId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Barang tidak boleh duplikat dalam satu pengajuan.');
    const dbItems = await this.items.find({ where: { id: In(ids), isActive: true } });
    if (dbItems.length !== ids.length) throw new NotFoundException('Salah satu barang tidak ditemukan.');
    const request = await this.requests.manager.transaction(async (manager) => {
      await this.assertResourceAvailableInTx(manager, {
        roomId: dto.roomId ?? null,
        labId: dto.labId ?? null,
        tanggalMulai: dto.tanggalMulai,
        durasiHari: dto.durasiHari,
      });
      await this.assertItemReservationsAvailableInTx(manager, {
        items: dto.items,
        tanggalMulai: dto.tanggalMulai,
        durasiHari: dto.durasiHari,
        missingAsNotFound: true,
      });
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

  async update(
    userId: string,
    role: Role,
    requestId: string,
    dto: UpdateLoanRequestDto,
  ) {
    if (role !== Role.MAHASISWA) {
      throw new ForbiddenException(
        'Hanya mahasiswa yang dapat mengubah pengajuan peminjaman.',
      );
    }

    const changedFields = (Object.keys(dto) as Array<keyof UpdateLoanRequestDto>).filter(
      (key) => dto[key] !== undefined,
    );
    if (!changedFields.length) {
      throw new BadRequestException(
        'Minimal satu perubahan data pengajuan harus dikirim.',
      );
    }
    if (dto.roomId && dto.labId) {
      throw new BadRequestException('Pilih tepat satu ruang atau laboratorium.');
    }

    return this.requests.manager.transaction(async (manager) => {
      const requestRepo = manager.getRepository(LoanRequest);
      const request = await requestRepo
        .createQueryBuilder('request')
        .where('request.id = :requestId', { requestId })
        .setLock('pessimistic_write')
        .getOne();
      if (!request) {
        throw new NotFoundException('Pengajuan tidak ditemukan.');
      }
      if (request.userId !== userId) {
        throw new ForbiddenException(
          'Anda tidak memiliki izin untuk mengubah pengajuan milik pengguna lain.',
        );
      }
      if (request.status === LoanRequestStatus.DRAFT) {
        throw new ConflictException(
          'Pengajuan hanya dapat diubah saat berstatus DIAJUKAN.',
        );
      }
      if (request.status !== LoanRequestStatus.DIAJUKAN) {
        throw new ConflictException(
          'Pengajuan yang sudah diverifikasi TU tidak dapat diubah; silakan buat pengajuan baru.',
        );
      }

      const nextTanggalMulai = dto.tanggalMulai ?? request.tanggalMulai;
      const nextDurasiHari = dto.durasiHari ?? request.durasiHari;
      let nextRoomId =
        dto.roomId !== undefined ? dto.roomId : request.roomId;
      let nextLabId = dto.labId !== undefined ? dto.labId : request.labId;
      if (dto.roomId && dto.labId === undefined) {
        nextRoomId = dto.roomId;
        nextLabId = null;
      } else if (dto.labId && dto.roomId === undefined) {
        nextRoomId = null;
        nextLabId = dto.labId;
      }

      if (dto.roomId !== undefined || dto.labId !== undefined) {
        if ((nextRoomId ? 1 : 0) + (nextLabId ? 1 : 0) !== 1) {
          throw new BadRequestException(
            'Pilih tepat satu ruang atau laboratorium.',
          );
        }
      }

      if (dto.tanggalMulai !== undefined) {
        this.assertMinimumAdvanceDaysWib(nextTanggalMulai);
      }

      const scheduleChanged =
        dto.tanggalMulai !== undefined ||
        dto.durasiHari !== undefined ||
        dto.roomId !== undefined ||
        dto.labId !== undefined;
      if (scheduleChanged) {
        if (nextRoomId) {
          const room = await manager
            .getRepository(Room)
            .findOne({ where: { id: nextRoomId, isActive: true } });
          if (!room) throw new NotFoundException('Ruang tidak ditemukan.');
        }
        if (nextLabId) {
          const lab = await manager
            .getRepository(Lab)
            .findOne({ where: { id: nextLabId, isActive: true } });
          if (!lab) {
            throw new NotFoundException('Laboratorium tidak ditemukan.');
          }
        }

        await this.assertResourceAvailableInTx(manager, {
          roomId: nextRoomId,
          labId: nextLabId,
          tanggalMulai: nextTanggalMulai,
          durasiHari: nextDurasiHari,
          excludeRequestId: request.id,
        });
      }

      const requestItemRepo = manager.getRepository(LoanRequestItem);
      const needsItemReservationCheck =
        dto.items !== undefined ||
        dto.tanggalMulai !== undefined ||
        dto.durasiHari !== undefined;
      let currentDetails: LoanRequestItem[];
      if (dto.items !== undefined) {
        if (!dto.items.length) {
          throw new BadRequestException('Minimal satu barang harus diajukan.');
        }
        const ids = dto.items.map((item) => item.itemId);
        if (new Set(ids).size !== ids.length) {
          throw new BadRequestException(
            'Barang tidak boleh duplikat dalam satu pengajuan.',
          );
        }
        await this.assertItemReservationsAvailableInTx(manager, {
          items: dto.items,
          tanggalMulai: nextTanggalMulai,
          durasiHari: nextDurasiHari,
          excludeRequestId: request.id,
          missingAsNotFound: true,
        });
        await requestItemRepo.delete({ loanRequestId: request.id });
        currentDetails = await requestItemRepo.save(
          dto.items.map((item) =>
            requestItemRepo.create({
              loanRequestId: request.id,
              itemId: item.itemId,
              jumlah: item.jumlah,
            }),
          ),
        );
      } else {
        currentDetails = await requestItemRepo.find({
          where: { loanRequestId: request.id },
        });
        if (needsItemReservationCheck && currentDetails.length) {
          await this.assertItemReservationsAvailableInTx(manager, {
            items: currentDetails.map((detail) => ({
              itemId: detail.itemId,
              jumlah: detail.jumlah,
            })),
            tanggalMulai: nextTanggalMulai,
            durasiHari: nextDurasiHari,
            excludeRequestId: request.id,
            missingAsNotFound: true,
          });
        }
      }

      request.tanggalMulai = nextTanggalMulai;
      request.durasiHari = nextDurasiHari;
      request.roomId = nextRoomId;
      request.labId = nextLabId;
      if (dto.keperluan !== undefined) request.keperluan = dto.keperluan;
      if (dto.unitKerja !== undefined) request.unitKerja = dto.unitKerja;
      if (dto.penanggungJawab !== undefined) {
        request.penanggungJawab = dto.penanggungJawab;
      }
      if (dto.kontakPeminjam !== undefined) {
        request.kontakPeminjam = dto.kontakPeminjam;
      }

      const saved = await requestRepo.save(request);
      await this.recordStatus(
        manager,
        saved,
        LoanRequestStatus.DIAJUKAN,
        LoanRequestStatus.DIAJUKAN,
        userId,
        role,
        `Perubahan pengajuan oleh peminjam (${changedFields.join(', ')})`,
      );

      return {
        ...saved,
        barang: currentDetails.map((detail) => ({
          itemId: detail.itemId,
          jumlah: detail.jumlah,
        })),
      };
    });
  }

  async findMine(userId: string, page?: number, limit?: number) {
    const pagination = this.normalizePagination(page, limit);
    const requests = await this.requests.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      ...(pagination
        ? {
            skip: (pagination.page - 1) * pagination.limit,
            take: pagination.limit,
          }
        : {}),
    });
    return requests.map((request) => ({
      ...request,
      ...evaluateLoanWaitSla(request),
    }));
  }

  async findTuFacultyRequests(actorId: string, page?: number, limit?: number) {
    const pagination = this.normalizePagination(page, limit);
    const facultyId = await this.getTuFaculty(actorId, this.users);
    const qb = this.requests.createQueryBuilder('request')
      .innerJoin(User, 'student', 'student.id = request.userId')
      .where('student.fakultasId = :facultyId', { facultyId })
      .andWhere('student.role = :studentRole', { studentRole: Role.MAHASISWA })
      .andWhere('request.status != :draftStatus', { draftStatus: LoanRequestStatus.DRAFT })
      .orderBy('request.createdAt', 'DESC');
    if (pagination) {
      qb.skip((pagination.page - 1) * pagination.limit).take(pagination.limit);
    }
    const requests = await qb.getMany();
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
    const [riwayatStatus, notifikasiKabiro] = await Promise.all([
      this.getStatusHistoryWithActorNames(requestId),
      this.notificationsService.findSummaryByLoanRequest(requestId),
    ]);
    return { ...hydrated, riwayatStatus, notifikasiKabiro };
  }

  async findBaumRequests(
    status?: LoanRequestStatus,
    page?: number,
    limit?: number,
  ) {
    const pagination = this.normalizePagination(page, limit);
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

    qb.orderBy('request.createdAt', 'DESC');
    if (pagination) {
      qb.skip((pagination.page - 1) * pagination.limit).take(pagination.limit);
    }
    const requests = await qb.getMany();
    return this.hydrateLoanRequests(requests);
  }

  async findBaumRequestById(requestId: string) {
    const request = await this.requests.findOne({ where: { id: requestId } });
    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan.');
    await this.assertBaumRequestScope(request);
    const [hydrated] = await this.hydrateLoanRequests([request]);
    const [riwayatStatus, notifikasiKabiro] = await Promise.all([
      this.getStatusHistoryWithActorNames(requestId),
      this.notificationsService.findSummaryByLoanRequest(requestId),
    ]);
    return { ...hydrated, riwayatStatus, notifikasiKabiro };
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

  async getApprovalLetterPdf(
    requestId: string,
    actorId: string,
    role: Role,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const request = await this.requests.findOne({ where: { id: requestId } });
    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan.');

    if (role === Role.MAHASISWA) {
      if (request.userId !== actorId) {
        throw new ForbiddenException(
          'Anda tidak memiliki izin untuk mengunduh surat pengajuan pengguna lain.',
        );
      }
    } else if (role === Role.TU) {
      await this.assertTuRequestScope(request, actorId, this.users);
    } else if (
      ![Role.BAUM_STAFF, Role.KABAG_UMUM, Role.KABIRO].includes(role)
    ) {
      throw new ForbiddenException(
        'Role tidak berwenang mengunduh surat persetujuan.',
      );
    }

    if (
      ![
        LoanRequestStatus.DISETUJUI,
        LoanRequestStatus.DIKELUARKAN,
        LoanRequestStatus.SELESAI,
      ].includes(request.status)
    ) {
      throw new ConflictException(
        'Surat persetujuan PDF hanya tersedia setelah pengajuan disetujui.',
      );
    }

    let buffer = await this.approvalLetterPdfService.readExisting(request.id);
    if (!buffer) {
      const approvalEntry = await this.statusHistories.findOne({
        where: {
          loanRequestId: request.id,
          toStatus: LoanRequestStatus.DISETUJUI,
        },
        order: { createdAt: 'DESC' },
      });
      buffer = await this.generateApprovalLetterForRequest(
        request,
        approvalEntry?.actorId ?? actorId,
        approvalEntry?.createdAt ?? new Date(),
      );
    }

    return {
      buffer,
      filename: `surat-persetujuan-${request.id}.pdf`,
    };
  }

  async addDocument(
    userId: string,
    role: Role,
    requestId: string,
    jenis: string,
    file: UploadedDocumentFile,
  ): Promise<Omit<LoanDocument, 'storagePath'>> {
    if (role !== Role.MAHASISWA) throw new ForbiddenException('Hanya mahasiswa yang dapat mengunggah dokumen pengajuan.');
    const request = await this.requests.findOne({ where: { id: requestId, userId } });
    if (!request) throw new NotFoundException('Pengajuan tidak ditemukan.');
    if (
      request.status !== LoanRequestStatus.DRAFT &&
      request.status !== LoanRequestStatus.DIAJUKAN
    ) {
      throw new ConflictException(
        'Pengajuan yang sudah diverifikasi TU tidak dapat diubah; silakan buat pengajuan baru.',
      );
    }
    if (!Object.values(LoanDocumentType).includes(jenis as LoanDocumentType)) throw new BadRequestException('Jenis dokumen tidak valid.');
    const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!allowed.includes(file.mimetype)) throw new BadRequestException('Format dokumen tidak didukung.');
    if (!this.hasValidDocumentSignature(file.mimetype, file.buffer)) {
      throw new BadRequestException(
        'Isi file tidak sesuai dengan format dokumen yang diizinkan (PDF, JPEG, PNG).',
      );
    }
    const maxBytes = Number(process.env.UPLOAD_MAX_BYTES ?? 10 * 1024 * 1024);
    if (file.size > maxBytes) throw new BadRequestException('Ukuran dokumen melebihi batas konfigurasi.');

    const storageRoot = this.getPrivateDocumentsRoot();
    const fileId = randomUUID();
    const relativePath = join('storage', 'private', 'documents', fileId);
    const absolutePath = join(storageRoot, fileId);
    await mkdir(storageRoot, { recursive: true });
    await writeFile(absolutePath, file.buffer);

    let replacedPaths: string[] = [];
    let savedDoc: LoanDocument;
    try {
      savedDoc = await this.requests.manager.transaction(async (manager) => {
        const docRepo = manager.getRepository(LoanDocument);
        const existingDocs = await docRepo.find({
          where: { loanRequestId: requestId, jenis: jenis as LoanDocumentType },
        });
        if (existingDocs.length) {
          replacedPaths = existingDocs.map((doc) => doc.storagePath);
          await docRepo.delete(existingDocs.map((doc) => doc.id));
        }

        const persisted = await docRepo.save(
          docRepo.create({
            loanRequestId: requestId,
            jenis: jenis as LoanDocumentType,
            namaAsli: file.originalname,
            mimeType: file.mimetype,
            ukuran: file.size,
            storagePath: relativePath,
          }),
        );
        await this.recordStatus(
          manager,
          request,
          request.status,
          request.status,
          userId,
          role,
          `Unggah dokumen ${jenis}`,
        );
        return persisted;
      });
    } catch (error) {
      await unlink(absolutePath).catch(() => undefined);
      throw error;
    }

    for (const oldPath of replacedPaths) {
      await unlink(this.resolvePrivateDocumentPath(oldPath)).catch(
        () => undefined,
      );
    }

    return {
      id: savedDoc.id,
      loanRequestId: savedDoc.loanRequestId,
      jenis: savedDoc.jenis,
      namaAsli: savedDoc.namaAsli,
      mimeType: savedDoc.mimeType,
      ukuran: savedDoc.ukuran,
      createdAt: savedDoc.createdAt,
    };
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
      if (lockedRequest.roomId || lockedRequest.labId) {
        await this.assertResourceAvailableInTx(manager, {
          roomId: lockedRequest.roomId,
          labId: lockedRequest.labId,
          tanggalMulai: lockedRequest.tanggalMulai,
          durasiHari: lockedRequest.durasiHari,
          excludeRequestId: lockedRequest.id,
        });
      }
      const details = await manager
        .getRepository(LoanRequestItem)
        .find({ where: { loanRequestId: requestId } });
      if (details.length) {
        await this.assertItemReservationsAvailableInTx(manager, {
          items: details.map((detail) => ({
            itemId: detail.itemId,
            jumlah: detail.jumlah,
          })),
          tanggalMulai: lockedRequest.tanggalMulai,
          durasiHari: lockedRequest.durasiHari,
          excludeRequestId: lockedRequest.id,
        });
      }
      const previousStatus = lockedRequest.status;
      lockedRequest.status = LoanRequestStatus.DIAJUKAN;
      const saved = await manager.getRepository(LoanRequest).save(lockedRequest);
      await this.recordStatus(manager, saved, previousStatus, saved.status, userId, role, null);
      await this.notificationsService.notifyStatusChange(manager, {
        loanRequest: saved,
        toStatus: saved.status,
        actorId: userId,
        actorRole: role,
        reason: null,
      });
      return saved;
    });
  }

  async decideByTu(
    requestId: string,
    actorId: string,
    role: Role,
    dto: TuDecisionDto,
  ): Promise<LoanRequest> {
    if (role !== Role.TU) {
      throw new ForbiddenException(
        'Hanya TU fakultas yang dapat memberikan keputusan verifikasi tahap pertama.',
      );
    }
    if (dto.keputusan === TuDecision.SETUJU) {
      return this.transition(requestId, actorId, role, 'verify');
    }
    if (dto.keputusan === TuDecision.TOLAK) {
      if (!dto.alasan?.trim()) {
        throw new BadRequestException('Alasan penolakan wajib diisi.');
      }
      return this.transition(requestId, actorId, role, 'reject', dto.alasan);
    }
    throw new BadRequestException('Keputusan TU tidak valid.');
  }

  async decideByBaum(
    requestId: string,
    actorId: string,
    role: Role,
    dto: BaumDecisionDto,
  ): Promise<LoanRequest> {
    if (role !== Role.KABAG_UMUM) {
      throw new ForbiddenException(
        'Hanya Kabag Umum yang berwenang mengambil keputusan akhir (BR-04).',
      );
    }
    if (dto.keputusan === BaumDecision.TOLAK && !dto.alasan?.trim()) {
      throw new BadRequestException('Alasan penolakan wajib diisi.');
    }
    if (
      dto.keputusan !== BaumDecision.SETUJU &&
      dto.keputusan !== BaumDecision.TOLAK
    ) {
      throw new BadRequestException('Keputusan BAUM tidak valid.');
    }

    const saved = await this.requests.manager.transaction(async (manager) => {
      const request = await manager
        .getRepository(LoanRequest)
        .createQueryBuilder('request')
        .where('request.id = :requestId', { requestId })
        .setLock('pessimistic_write')
        .getOne();
      if (!request) throw new NotFoundException('Pengajuan tidak ditemukan.');
      if (request.status !== LoanRequestStatus.DIPROSES_BAUM) {
        throw new ConflictException(
          'Keputusan akhir hanya dapat diberikan pada pengajuan berstatus DIPROSES_BAUM.',
        );
      }

      const previousStatus = request.status;
      let auditReason: string | null = null;
      if (dto.keputusan === BaumDecision.SETUJU) {
        await this.assertAvailabilityForDecision(manager, request);
        request.status = LoanRequestStatus.DISETUJUI;
        request.rejectionReason = null;
      } else {
        request.status = LoanRequestStatus.DITOLAK;
        request.rejectionReason = dto.alasan!.trim();
        auditReason = request.rejectionReason;
      }

      const persisted = await manager.getRepository(LoanRequest).save(request);
      await this.recordStatus(
        manager,
        persisted,
        previousStatus,
        persisted.status,
        actorId,
        role,
        auditReason,
      );
      await this.notificationsService.notifyStatusChange(manager, {
        loanRequest: persisted,
        toStatus: persisted.status,
        actorId,
        actorRole: role,
        reason: auditReason,
      });
      await this.notificationsService.notifyKabiroDecision(manager, {
        loanRequest: persisted,
        decisionStatus: persisted.status as
          | LoanRequestStatus.DISETUJUI
          | LoanRequestStatus.DITOLAK,
        actorId,
        actorRole: role,
        reason: auditReason,
      });
      return persisted;
    });

    if (saved.status === LoanRequestStatus.DISETUJUI) {
      try {
        await this.generateApprovalLetterForRequest(saved, actorId, new Date());
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `Pembuatan PDF awal surat persetujuan untuk pengajuan ${saved.id} gagal pasca-commit (akan di-generate ulang saat diunduh): ${message}`,
        );
      }
    }
    return saved;
  }

  async transition(requestId: string, actorId: string, role: Role, action: 'verify' | 'process' | 'approve' | 'reject', reason?: string): Promise<LoanRequest> {
    if (action === 'approve') {
      return this.decideByBaum(requestId, actorId, role, {
        keputusan: BaumDecision.SETUJU,
      });
    }
    if (action === 'reject' && role === Role.KABAG_UMUM) {
      if (!reason?.trim()) {
        throw new BadRequestException('Alasan penolakan wajib diisi.');
      }
      return this.decideByBaum(requestId, actorId, role, {
        keputusan: BaumDecision.TOLAK,
        alasan: reason,
      });
    }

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
        if (![Role.TU, Role.BAUM_STAFF].includes(role)) {
          throw new ForbiddenException('Role ini tidak memiliki izin untuk menolak pengajuan.');
        }
        if (!reason?.trim()) throw new BadRequestException('Alasan penolakan wajib diisi.');
        if (role === Role.BAUM_STAFF && ![LoanRequestStatus.DIVERIFIKASI_TU, LoanRequestStatus.DIPROSES_BAUM].includes(request.status)) {
          throw new ConflictException('BAUM hanya dapat menolak pengajuan yang sudah diverifikasi TU atau sedang diproses.');
        }
        request.status = LoanRequestStatus.DITOLAK;
        request.rejectionReason = reason.trim();
        auditReason = request.rejectionReason;
      } else if (action === 'verify' && role === Role.TU && request.status === LoanRequestStatus.DIAJUKAN) {
        request.status = LoanRequestStatus.DIVERIFIKASI_TU;
      } else if (action === 'process' && role === Role.BAUM_STAFF && request.status === LoanRequestStatus.DIVERIFIKASI_TU) {
        request.status = LoanRequestStatus.DIPROSES_BAUM;
      } else {
        throw new ConflictException('Transisi status atau role tidak valid.');
      }

      const persisted = await manager.getRepository(LoanRequest).save(request);
      await this.recordStatus(manager, persisted, previousStatus, persisted.status, actorId, role, auditReason);
      await this.notificationsService.notifyStatusChange(manager, {
        loanRequest: persisted,
        toStatus: persisted.status,
        actorId,
        actorRole: role,
        reason: auditReason,
      });
      return persisted;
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
      await this.notificationsService.notifyStatusChange(manager, {
        loanRequest: saved,
        toStatus: saved.status,
        actorId,
        actorRole: Role.BAUM_STAFF,
        reason: null,
      });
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
    for (const document of documents) {
      const list = docsByRequest.get(document.loanRequestId);
      if (list) list.push(document);
      else docsByRequest.set(document.loanRequestId, [document]);
    }
    for (const detail of requestItems) {
      const list = detailsByRequest.get(detail.loanRequestId);
      if (list) list.push(detail);
      else detailsByRequest.set(detail.loanRequestId, [detail]);
    }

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
        ...evaluateLoanWaitSla(request),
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
    const filePath = this.resolvePrivateDocumentPath(document.storagePath);
    try {
      const fileStat = await stat(filePath);
      if (!fileStat.isFile()) throw new NotFoundException('File dokumen tidak ditemukan.');
    } catch {
      throw new NotFoundException('File dokumen tidak ditemukan.');
    }
    return { stream: createReadStream(filePath), mimeType: document.mimeType, filename: document.namaAsli };
  }

  private getPrivateDocumentsRoot(): string {
    return resolve(
      process.env.PRIVATE_DOCUMENTS_DIR ||
        join(process.cwd(), 'storage', 'private', 'documents'),
    );
  }

  private resolvePrivateDocumentPath(storagePath: string): string {
    const storageRoot = this.getPrivateDocumentsRoot();
    const filePath = resolve(storageRoot, basename(storagePath));
    if (!filePath.startsWith(`${storageRoot}${sep}`)) {
      throw new ForbiddenException('Lokasi dokumen tidak valid.');
    }
    return filePath;
  }

  private normalizePagination(
    page?: number,
    limit?: number,
  ): { page: number; limit: number } | null {
    if (page === undefined && limit === undefined) {
      return null;
    }
    const parsedPage = Number(page ?? 1);
    const parsedLimit = Number(limit ?? 20);
    if (
      !Number.isInteger(parsedPage) ||
      parsedPage < 1 ||
      !Number.isInteger(parsedLimit) ||
      parsedLimit < 1 ||
      parsedLimit > 100
    ) {
      throw new BadRequestException(
        'Parameter pagination page (>= 1) dan limit (1-100) harus berupa bilangan bulat valid.',
      );
    }
    return { page: parsedPage, limit: parsedLimit };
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

  private async assertAvailabilityForDecision(
    manager: EntityManager,
    request: LoanRequest,
  ): Promise<void> {
    if (request.roomId) {
      const room = await manager
        .getRepository(Room)
        .findOne({ where: { id: request.roomId, isActive: true } });
      if (!room) throw new NotFoundException('Ruang tidak ditemukan atau tidak aktif.');
    } else if (request.labId) {
      const lab = await manager
        .getRepository(Lab)
        .findOne({ where: { id: request.labId, isActive: true } });
      if (!lab) throw new NotFoundException('Laboratorium tidak ditemukan atau tidak aktif.');
    } else {
      throw new BadRequestException('Pengajuan tidak memiliki ruang atau laboratorium.');
    }

    await this.assertResourceAvailableInTx(manager, {
      roomId: request.roomId,
      labId: request.labId,
      tanggalMulai: request.tanggalMulai,
      durasiHari: request.durasiHari,
      excludeRequestId: request.id,
    });

    const details = await manager
      .getRepository(LoanRequestItem)
      .find({ where: { loanRequestId: request.id } });
    if (!details.length) {
      throw new BadRequestException('Pengajuan tidak memiliki daftar barang.');
    }
    await this.assertItemReservationsAvailableInTx(manager, {
      items: details.map((detail) => ({
        itemId: detail.itemId,
        jumlah: detail.jumlah,
      })),
      tanggalMulai: request.tanggalMulai,
      durasiHari: request.durasiHari,
      excludeRequestId: request.id,
    });
  }

  /**
   * Memvalidasi sisa kuota reservasi K-01 Opsi A pada setiap tanggal d dalam
   * rentang [tanggalMulai, tanggalMulai + durasiHari) di dalam transaksi aktif
   * dengan pessimistic_write lock terurut ascending pada baris items.
   */
  private async assertItemReservationsAvailableInTx(
    manager: EntityManager,
    params: {
      items: Array<{ itemId: string; jumlah: number }>;
      tanggalMulai: string;
      durasiHari: number;
      excludeRequestId?: string;
      missingAsNotFound?: boolean;
    },
  ): Promise<void> {
    if (!params.items.length) return;
    const sortedIds = [...new Set(params.items.map((item) => item.itemId))].sort();
    const itemQb = manager
      .getRepository(Item)
      .createQueryBuilder('item')
      .where('item.id IN (:...ids)', { ids: sortedIds })
      .andWhere('item.isActive = 1');
    if (typeof itemQb.orderBy === 'function') {
      itemQb.orderBy('item.id', 'ASC');
    }
    const lockedItems = await itemQb.setLock('pessimistic_write').getMany();

    if (params.missingAsNotFound && lockedItems.length !== sortedIds.length) {
      throw new NotFoundException('Salah satu barang tidak ditemukan.');
    }

    const endDate = this.addDaysToYmd(params.tanggalMulai, params.durasiHari);
    const lriRepo = manager.getRepository(LoanRequestItem);
    let overlappingRows: Array<{
      itemId: string;
      jumlah: string | number;
      tanggalMulai: string;
      durasiHari: string | number;
    }> = [];

    if (typeof lriRepo.createQueryBuilder === 'function') {
      const overlappingQb = lriRepo
        .createQueryBuilder('lri')
        .innerJoin(LoanRequest, 'lr', 'lr.id = lri.loanRequestId')
        .select('lri.itemId', 'itemId')
        .addSelect('lri.jumlah', 'jumlah')
        .addSelect('lr.tanggalMulai', 'tanggalMulai')
        .addSelect('lr.durasiHari', 'durasiHari')
        .where('lri.itemId IN (:...ids)', { ids: sortedIds })
        .andWhere('lr.status IN (:...statuses)', {
          statuses: RESERVATION_ACTIVE_STATUSES,
        })
        .andWhere('lr.tanggalMulai < :endDate', { endDate })
        .andWhere(
          'DATE_ADD(lr.tanggalMulai, INTERVAL lr.durasiHari DAY) > :startDate',
          { startDate: params.tanggalMulai },
        );
      if (params.excludeRequestId) {
        overlappingQb.andWhere('lr.id != :excludeRequestId', {
          excludeRequestId: params.excludeRequestId,
        });
      }
      overlappingRows = await overlappingQb.getRawMany();
    }

    const rowsByItem = new Map<
      string,
      Array<{ start: string; end: string; jumlah: number }>
    >();
    for (const row of overlappingRows) {
      const rowEnd = this.addDaysToYmd(
        row.tanggalMulai,
        Number(row.durasiHari),
      );
      const entry = {
        start: row.tanggalMulai,
        end: rowEnd,
        jumlah: Number(row.jumlah),
      };
      const existing = rowsByItem.get(row.itemId);
      if (existing) existing.push(entry);
      else rowsByItem.set(row.itemId, [entry]);
    }

    const totalDays = Math.max(1, params.durasiHari);
    for (const requested of params.items) {
      const item = lockedItems.find(
        (candidate) => candidate.id === requested.itemId,
      );
      if (!item) {
        throw new ConflictException(
          `Stok barang ${requested.itemId} tidak mencukupi pada tanggal yang diminta.`,
        );
      }

      const itemReservations = rowsByItem.get(requested.itemId) ?? [];
      for (let offset = 0; offset < totalDays; offset++) {
        const day = this.addDaysToYmd(params.tanggalMulai, offset);
        let reservedOnDay = 0;
        for (const reservation of itemReservations) {
          if (reservation.start <= day && reservation.end > day) {
            reservedOnDay += reservation.jumlah;
          }
        }
        const availableOnDay = Math.max(
          0,
          item.totalStok - item.jumlahDipinjam - reservedOnDay,
        );
        if (requested.jumlah > availableOnDay) {
          throw new ConflictException(
            `Stok barang ${item.nama} tidak mencukupi pada tanggal yang diminta.`,
          );
        }
      }
    }
  }

  private async generateApprovalLetterForRequest(
    request: LoanRequest,
    approverId: string,
    approvedAt: Date,
  ): Promise<Buffer> {
    const [hydrated] = await this.hydrateLoanRequests([request]);
    const approver = await this.users.findOne({
      where: { id: approverId },
      select: { id: true, namaLengkap: true },
    });
    return this.approvalLetterPdfService.generateAndSave({
      requestId: request.id,
      tanggalMulai: request.tanggalMulai,
      durasiHari: request.durasiHari,
      keperluan: request.keperluan,
      unitKerja: request.unitKerja,
      penanggungJawab: request.penanggungJawab,
      kontakPeminjam: request.kontakPeminjam,
      approvedAt,
      approverName: approver?.namaLengkap ?? 'Kepala Bagian Umum UKRI',
      peminjam: hydrated?.peminjam ?? null,
      ruang: hydrated?.ruang ?? null,
      laboratorium: hydrated?.laboratorium ?? null,
      barang: hydrated?.barang ?? [],
    });
  }

  private async assertResourceAvailableInTx(
    manager: EntityManager,
    params: {
      roomId: string | null;
      labId: string | null;
      tanggalMulai: string;
      durasiHari: number;
      excludeRequestId?: string;
    },
  ): Promise<void> {
    if (params.roomId) {
      await manager.getRepository(Room).findOne({
        where: { id: params.roomId, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });
    } else if (params.labId) {
      await manager.getRepository(Lab).findOne({
        where: { id: params.labId, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });
    }

    const endDate = this.addDaysToYmd(params.tanggalMulai, params.durasiHari);
    const activeStatuses = [
      LoanRequestStatus.DIAJUKAN,
      LoanRequestStatus.DIVERIFIKASI_TU,
      LoanRequestStatus.DIPROSES_BAUM,
      LoanRequestStatus.DISETUJUI,
      LoanRequestStatus.DIKELUARKAN,
    ];

    const query = manager
      .getRepository(LoanRequest)
      .createQueryBuilder('other')
      .where('other.status IN (:...statuses)', { statuses: activeStatuses });

    if (params.excludeRequestId) {
      query.andWhere('other.id != :requestId', {
        requestId: params.excludeRequestId,
      });
    }

    const conflict = await query
      .andWhere(
        params.roomId
          ? 'other.roomId = :resourceId'
          : 'other.labId = :resourceId',
        { resourceId: params.roomId ?? params.labId },
      )
      .andWhere('other.tanggalMulai < :endDate', { endDate })
      .andWhere(
        'DATE_ADD(other.tanggalMulai, INTERVAL other.durasiHari DAY) > :startDate',
        { startDate: params.tanggalMulai },
      )
      .getOne();

    if (conflict) {
      throw new ConflictException(
        'Ruang atau laboratorium tidak tersedia pada tanggal tersebut.',
      );
    }
  }

  private addDaysToYmd(ymd: string, days: number): string {
    const [year, month, day] = ymd.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day + days))
      .toISOString()
      .slice(0, 10);
  }

  private assertMinimumAdvanceDaysWib(
    tanggalMulai: string,
    now: Date = new Date(),
  ): void {
    const todayWibYmd = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    const [ty, tm, td] = todayWibYmd.split('-').map(Number);
    const [sy, sm, sd] = tanggalMulai.split('-').map(Number);
    const diffDays = Math.floor(
      (Date.UTC(sy, sm - 1, sd) - Date.UTC(ty, tm - 1, td)) / 86_400_000,
    );
    if (diffDays < 7) {
      throw new BadRequestException('Tanggal peminjaman harus minimal H-7.');
    }
  }

  private hasValidDocumentSignature(mimeType: string, buffer: Buffer): boolean {
    if (!buffer || buffer.length < 4) return false;
    if (mimeType === 'application/pdf') {
      return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    }
    if (mimeType === 'image/jpeg') {
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (mimeType === 'image/png') {
      const pngMagic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
      return (
        buffer.length >= 8 &&
        pngMagic.every((byte, idx) => buffer[idx] === byte)
      );
    }
    return false;
  }

  private async recordStatus(manager: EntityManager, request: LoanRequest, fromStatus: LoanRequestStatus | null, toStatus: LoanRequestStatus, actorId: string, actorRole: Role, reason: string | null): Promise<void> {
    await manager.getRepository(LoanRequestStatusHistory).save(manager.getRepository(LoanRequestStatusHistory).create({ loanRequestId: request.id, fromStatus, toStatus, actorId, actorRole, reason }));
  }
}
