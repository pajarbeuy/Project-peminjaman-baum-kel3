import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, FindOptionsWhere, In, Repository } from 'typeorm';
import { Notification } from './entities/notification.entity';
import { NotificationType } from '../common/enums/notification-type.enum';
import { LoanRequestStatus } from '../common/enums/loan-request-status.enum';
import { Role } from '../common/enums/role.enum';
import { User } from '../users/entities/user.entity';
import { LoanRequest } from '../loan-requests/entities/loan-request.entity';
import { LoanRequestStatusHistory } from '../loan-requests/entities/loan-request-status-history.entity';

export interface NotifyKabiroDecisionParams {
  loanRequest: LoanRequest;
  decisionStatus: LoanRequestStatus.DISETUJUI | LoanRequestStatus.DITOLAK;
  actorId: string;
  actorRole: Role;
  reason: string | null;
}

export interface NotifyStatusChangeParams {
  loanRequest: LoanRequest;
  toStatus: LoanRequestStatus;
  actorId: string;
  actorRole: Role;
  reason: string | null;
}

const STATUS_LABELS: Record<LoanRequestStatus, string> = {
  [LoanRequestStatus.DRAFT]: 'Draft',
  [LoanRequestStatus.DIAJUKAN]: 'Diajukan (Menunggu Verifikasi TU)',
  [LoanRequestStatus.DIVERIFIKASI_TU]: 'Diverifikasi TU (Diteruskan ke BAUM)',
  [LoanRequestStatus.DIPROSES_BAUM]: 'Diproses BAUM',
  [LoanRequestStatus.DISETUJUI]: 'Disetujui',
  [LoanRequestStatus.DIKELUARKAN]: 'Barang/Ruang Dikeluarkan',
  [LoanRequestStatus.SELESAI]: 'Selesai',
  [LoanRequestStatus.DITOLAK]: 'Ditolak',
};

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly notifications: Repository<Notification>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(LoanRequest)
    private readonly loanRequests: Repository<LoanRequest>,
  ) {}

  async notifyKabiroDecision(
    manager: EntityManager,
    params: NotifyKabiroDecisionParams,
  ): Promise<Notification[]> {
    const kabiroUsers = await manager.getRepository(User).find({
      where: { role: Role.KABIRO, isActive: true },
      select: { id: true, role: true, isActive: true },
    });
    if (!kabiroUsers.length) {
      return [];
    }

    const { loanRequest, decisionStatus, actorId, actorRole, reason } = params;
    const isApproved = decisionStatus === LoanRequestStatus.DISETUJUI;
    const title = isApproved
      ? 'Keputusan akhir peminjaman disetujui'
      : 'Keputusan akhir peminjaman ditolak';
    const baseMessage = `Pengajuan dari unit ${loanRequest.unitKerja} untuk tanggal ${loanRequest.tanggalMulai} (${loanRequest.durasiHari} hari) telah ${isApproved ? 'disetujui' : 'ditolak'}.`;
    const message =
      !isApproved && reason?.trim()
        ? `${baseMessage} Alasan: ${reason.trim()}`.slice(0, 1000)
        : baseMessage.slice(0, 1000);

    const notificationRepo = manager.getRepository(Notification);
    const records = kabiroUsers.map((recipient) =>
      notificationRepo.create({
        recipientId: recipient.id,
        loanRequestId: loanRequest.id,
        type: NotificationType.KEPUTUSAN_AKHIR_DIKETAHUI,
        decisionStatus,
        title,
        message,
        actorId,
        actorRole,
        isRead: false,
        readAt: null,
        isAcknowledged: false,
        acknowledgedAt: null,
        acknowledgedBy: null,
      }),
    );

    return notificationRepo.save(records);
  }

  async notifyStatusChange(
    manager: EntityManager,
    params: NotifyStatusChangeParams,
  ): Promise<Notification[]> {
    const { loanRequest, toStatus, actorId, actorRole, reason } = params;
    const userRepo = manager.getRepository(User);
    const recipientIds = new Set<string>();

    if (loanRequest.userId) {
      recipientIds.add(loanRequest.userId);
    }

    const borrowerFacultyId = async (): Promise<string | null> => {
      if (!loanRequest.userId) return null;
      const borrower = await userRepo.findOne({
        where: { id: loanRequest.userId },
        select: { id: true, fakultasId: true },
      });
      return borrower?.fakultasId ?? null;
    };

    if (toStatus === LoanRequestStatus.DIAJUKAN) {
      const facultyId = await borrowerFacultyId();
      if (facultyId) {
        const tuUsers = await userRepo.find({
          where: { role: Role.TU, fakultasId: facultyId, isActive: true },
          select: { id: true },
        });
        for (const tu of tuUsers) recipientIds.add(tu.id);
      }
    } else if (
      toStatus === LoanRequestStatus.DIVERIFIKASI_TU ||
      toStatus === LoanRequestStatus.DISETUJUI
    ) {
      const baumStaff = await userRepo.find({
        where: { role: Role.BAUM_STAFF, isActive: true },
        select: { id: true },
      });
      for (const staff of baumStaff) recipientIds.add(staff.id);
    } else if (toStatus === LoanRequestStatus.DIPROSES_BAUM) {
      const kabagUsers = await userRepo.find({
        where: { role: Role.KABAG_UMUM, isActive: true },
        select: { id: true },
      });
      for (const kabag of kabagUsers) recipientIds.add(kabag.id);
    } else if (
      toStatus === LoanRequestStatus.DITOLAK &&
      (actorRole === Role.BAUM_STAFF || actorRole === Role.KABAG_UMUM)
    ) {
      const facultyId = await borrowerFacultyId();
      if (facultyId) {
        const tuUsers = await userRepo.find({
          where: { role: Role.TU, fakultasId: facultyId, isActive: true },
          select: { id: true },
        });
        for (const tu of tuUsers) recipientIds.add(tu.id);
      }
    }

    if (!recipientIds.size) {
      return [];
    }

    const label = STATUS_LABELS[toStatus] ?? toStatus;
    const title = `Status pengajuan: ${label}`;
    const baseMessage = `Pengajuan unit ${loanRequest.unitKerja} (${loanRequest.tanggalMulai}, ${loanRequest.durasiHari} hari) kini berstatus ${label}.`;
    const message =
      toStatus === LoanRequestStatus.DITOLAK && reason?.trim()
        ? `${baseMessage} Alasan: ${reason.trim()}`.slice(0, 1000)
        : baseMessage.slice(0, 1000);

    const notificationRepo = manager.getRepository(Notification);
    const records = [...recipientIds].map((recipientId) =>
      notificationRepo.create({
        recipientId,
        loanRequestId: loanRequest.id,
        type: NotificationType.PERUBAHAN_STATUS,
        decisionStatus: toStatus,
        title,
        message,
        actorId,
        actorRole,
        isRead: false,
        readAt: null,
        isAcknowledged: false,
        acknowledgedAt: null,
        acknowledgedBy: null,
      }),
    );

    return notificationRepo.save(records);
  }

  async findForUser(
    actorId: string,
    filters: { unread?: boolean; acknowledged?: boolean } = {},
  ) {
    const where: FindOptionsWhere<Notification> = { recipientId: actorId };
    if (filters.unread !== undefined) {
      where.isRead = filters.unread;
    }
    if (filters.acknowledged !== undefined) {
      where.isAcknowledged = filters.acknowledged;
    }

    const rows = await this.notifications.find({
      where,
      order: { createdAt: 'DESC' },
    });
    if (!rows.length) {
      return [];
    }

    const actorIds = [...new Set(rows.map((row) => row.actorId))];
    const requestIds = [...new Set(rows.map((row) => row.loanRequestId))];

    const [actors, requests] = await Promise.all([
      this.users.find({
        where: { id: In(actorIds) },
        select: { id: true, namaLengkap: true },
      }),
      this.loanRequests.find({
        where: { id: In(requestIds) },
        select: {
          id: true,
          tanggalMulai: true,
          durasiHari: true,
          keperluan: true,
          unitKerja: true,
          status: true,
          rejectionReason: true,
        },
      }),
    ]);

    const actorNames = new Map(
      actors.map((actor) => [actor.id, actor.namaLengkap]),
    );
    const requestsById = new Map(requests.map((req) => [req.id, req]));

    return rows.map((row) => {
      const loanRequest = requestsById.get(row.loanRequestId);
      return {
        ...row,
        actorName: actorNames.get(row.actorId) ?? null,
        pengajuan: loanRequest
          ? {
              id: loanRequest.id,
              tanggalMulai: loanRequest.tanggalMulai,
              durasiHari: loanRequest.durasiHari,
              keperluan: loanRequest.keperluan,
              unitKerja: loanRequest.unitKerja,
              status: loanRequest.status,
              rejectionReason: loanRequest.rejectionReason,
            }
          : null,
      };
    });
  }

  async findForKabiro(actorId: string, role: Role, acknowledged?: boolean) {
    if (role !== Role.KABIRO) {
      throw new ForbiddenException(
        'Hanya Kabiro Umum yang dapat mengakses notifikasi diketahui.',
      );
    }
    return this.findForUser(actorId, { acknowledged });
  }

  async countUnreadForUser(actorId: string) {
    const unreadCount = await this.notifications.count({
      where: { recipientId: actorId, isRead: false },
    });

    return {
      unreadCount,
      checkedAt: new Date().toISOString(),
    };
  }

  async countUnacknowledgedForKabiro(actorId: string, role: Role) {
    if (role !== Role.KABIRO) {
      throw new ForbiddenException(
        'Hanya Kabiro Umum yang dapat mengakses jumlah notifikasi diketahui.',
      );
    }

    const unreadCount = await this.notifications.count({
      where: { recipientId: actorId, isAcknowledged: false },
    });

    return {
      unreadCount,
      checkedAt: new Date().toISOString(),
    };
  }

  async markAsRead(
    notificationId: string,
    actorId: string,
  ): Promise<Notification> {
    const notification = await this.notifications.findOne({
      where: { id: notificationId },
    });
    if (!notification) {
      throw new NotFoundException('Notifikasi tidak ditemukan.');
    }
    if (notification.recipientId !== actorId) {
      throw new ForbiddenException(
        'Anda tidak memiliki akses untuk menandai notifikasi milik pengguna lain.',
      );
    }
    if (notification.isRead) {
      return notification;
    }

    notification.isRead = true;
    notification.readAt = new Date();
    return this.notifications.save(notification);
  }

  async markAllAsRead(actorId: string): Promise<{ updatedCount: number }> {
    const result = await this.notifications.update(
      { recipientId: actorId, isRead: false },
      { isRead: true, readAt: new Date() },
    );
    return { updatedCount: result.affected ?? 0 };
  }

  async acknowledge(
    notificationId: string,
    actorId: string,
    role: Role,
  ): Promise<Notification> {
    if (role !== Role.KABIRO) {
      throw new ForbiddenException(
        'Hanya Kabiro Umum yang dapat menandai notifikasi sebagai diketahui.',
      );
    }

    return this.notifications.manager.transaction(async (manager) => {
      const notifRepo = manager.getRepository(Notification);
      const locked = await notifRepo
        .createQueryBuilder('notification')
        .where('notification.id = :notificationId', { notificationId })
        .setLock('pessimistic_write')
        .getOne();
      if (!locked) {
        throw new NotFoundException('Notifikasi tidak ditemukan.');
      }
      if (locked.recipientId !== actorId) {
        throw new ForbiddenException(
          'Anda tidak memiliki akses untuk menandai notifikasi milik pengguna lain.',
        );
      }
      if (locked.isAcknowledged) {
        return locked;
      }

      const now = new Date();
      locked.isAcknowledged = true;
      locked.acknowledgedAt = now;
      locked.acknowledgedBy = actorId;
      if (!locked.isRead) {
        locked.isRead = true;
        locked.readAt = now;
      }
      const saved = await notifRepo.save(locked);

      const historyRepo = manager.getRepository(LoanRequestStatusHistory);
      await historyRepo.save(
        historyRepo.create({
          loanRequestId: saved.loanRequestId,
          fromStatus: saved.decisionStatus,
          toStatus: saved.decisionStatus,
          actorId,
          actorRole: Role.KABIRO,
          reason: 'Keputusan akhir diketahui oleh Kabiro Umum',
        }),
      );

      return saved;
    });
  }

  async findSummaryByLoanRequest(loanRequestId: string) {
    const rows = await this.notifications.find({
      where: {
        loanRequestId,
        type: NotificationType.KEPUTUSAN_AKHIR_DIKETAHUI,
      },
      order: { createdAt: 'ASC' },
    });
    if (!rows.length) {
      return [];
    }

    const recipientIds = [...new Set(rows.map((row) => row.recipientId))];
    const recipients = await this.users.find({
      where: { id: In(recipientIds) },
      select: { id: true, namaLengkap: true },
    });
    const recipientNames = new Map(
      recipients.map((recipient) => [recipient.id, recipient.namaLengkap]),
    );

    return rows.map((row) => ({
      id: row.id,
      recipientId: row.recipientId,
      recipientName: recipientNames.get(row.recipientId) ?? null,
      decisionStatus: row.decisionStatus,
      isAcknowledged: row.isAcknowledged,
      acknowledgedAt: row.acknowledgedAt,
      createdAt: row.createdAt,
    }));
  }
}
