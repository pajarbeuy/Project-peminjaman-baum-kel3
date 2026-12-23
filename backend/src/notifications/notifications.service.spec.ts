import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { Notification } from './entities/notification.entity';
import { NotificationType } from '../common/enums/notification-type.enum';
import { LoanRequestStatus } from '../common/enums/loan-request-status.enum';
import { Role } from '../common/enums/role.enum';
import { User } from '../users/entities/user.entity';
import { LoanRequestStatusHistory } from '../loan-requests/entities/loan-request-status-history.entity';

describe('NotificationsService (Kabiro acknowledgement)', () => {
  let service: NotificationsService;
  let notificationsRepo: {
    find: jest.Mock;
    findOne: jest.Mock;
    save: jest.Mock;
    count: jest.Mock;
    update: jest.Mock;
    manager: { transaction: jest.Mock };
  };
  let usersRepo: { find: jest.Mock };
  let loanRequestsRepo: { find: jest.Mock };
  let managerUserRepo: { find: jest.Mock; findOne: jest.Mock };
  let managerNotifRepo: {
    create: jest.Mock;
    save: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let managerHistoryRepo: { create: jest.Mock; save: jest.Mock };
  let manager: { getRepository: jest.Mock };

  beforeEach(() => {
    managerUserRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
    };
    managerNotifRepo = {
      create: jest.fn((data) => data),
      save: jest.fn(async (records) => records),
      createQueryBuilder: jest.fn(() => ({
        where: jest.fn().mockReturnThis(),
        setLock: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(null),
      })),
    };
    managerHistoryRepo = {
      create: jest.fn((data) => data),
      save: jest.fn(async (record) => record),
    };
    manager = {
      getRepository: jest.fn((entity) => {
        if (entity === User) return managerUserRepo;
        if (entity === Notification) return managerNotifRepo;
        if (entity === LoanRequestStatusHistory) return managerHistoryRepo;
        throw new Error(`Unexpected repository: ${entity.name}`);
      }),
    };
    notificationsRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(async (entity) => entity),
      count: jest.fn().mockResolvedValue(0),
      update: jest.fn().mockResolvedValue({ affected: 0 }),
      manager: {
        transaction: jest.fn(async (callback) => callback(manager)),
      },
    };
    usersRepo = { find: jest.fn().mockResolvedValue([]) };
    loanRequestsRepo = { find: jest.fn().mockResolvedValue([]) };

    service = new NotificationsService(
      notificationsRepo as never,
      usersRepo as never,
      loanRequestsRepo as never,
    );
  });

  it('creates notifications for all active Kabiro accounts on final decision', async () => {
    managerUserRepo.find.mockResolvedValue([
      { id: 'kabiro-1', role: Role.KABIRO, isActive: true },
      { id: 'kabiro-2', role: Role.KABIRO, isActive: true },
    ]);

    const result = await service.notifyKabiroDecision(manager as never, {
      loanRequest: {
        id: 'req-1',
        unitKerja: 'HIMA SI',
        tanggalMulai: '2026-12-30',
        durasiHari: 2,
      } as never,
      decisionStatus: LoanRequestStatus.DITOLAK,
      actorId: 'kabag-1',
      actorRole: Role.KABAG_UMUM,
      reason: 'Ruang dipakai ujian',
    });

    expect(result).toHaveLength(2);
    expect(managerNotifRepo.save).toHaveBeenCalledWith([
      expect.objectContaining({
        recipientId: 'kabiro-1',
        loanRequestId: 'req-1',
        type: NotificationType.KEPUTUSAN_AKHIR_DIKETAHUI,
        decisionStatus: LoanRequestStatus.DITOLAK,
        isAcknowledged: false,
        message: expect.stringContaining('Ruang dipakai ujian'),
      }),
      expect.objectContaining({
        recipientId: 'kabiro-2',
        decisionStatus: LoanRequestStatus.DITOLAK,
      }),
    ]);
  });

  it('returns empty array without failing when no active Kabiro exists', async () => {
    managerUserRepo.find.mockResolvedValue([]);
    const result = await service.notifyKabiroDecision(manager as never, {
      loanRequest: {
        id: 'req-1',
        unitKerja: 'HIMA SI',
        tanggalMulai: '2026-12-30',
        durasiHari: 1,
      } as never,
      decisionStatus: LoanRequestStatus.DISETUJUI,
      actorId: 'kabag-1',
      actorRole: Role.KABAG_UMUM,
      reason: null,
    });
    expect(result).toEqual([]);
    expect(managerNotifRepo.save).not.toHaveBeenCalled();
  });

  it('lists hydrated notifications only for the authenticated Kabiro and supports acknowledged filter', async () => {
    notificationsRepo.find.mockResolvedValue([
      {
        id: 'notif-1',
        recipientId: 'kabiro-1',
        loanRequestId: 'req-1',
        type: NotificationType.KEPUTUSAN_AKHIR_DIKETAHUI,
        decisionStatus: LoanRequestStatus.DISETUJUI,
        actorId: 'kabag-1',
        actorRole: Role.KABAG_UMUM,
        isAcknowledged: false,
        acknowledgedAt: null,
        acknowledgedBy: null,
        createdAt: new Date(),
      },
    ]);
    usersRepo.find.mockResolvedValue([
      { id: 'kabag-1', namaLengkap: 'Kepala Bagian Umum UKRI' },
    ]);
    loanRequestsRepo.find.mockResolvedValue([
      {
        id: 'req-1',
        tanggalMulai: '2026-12-30',
        durasiHari: 2,
        keperluan: 'Seminar',
        unitKerja: 'HIMA SI',
        status: LoanRequestStatus.DISETUJUI,
        rejectionReason: null,
      },
    ]);

    const rows = await service.findForKabiro('kabiro-1', Role.KABIRO, false);

    expect(notificationsRepo.find).toHaveBeenCalledWith({
      where: { recipientId: 'kabiro-1', isAcknowledged: false },
      order: { createdAt: 'DESC' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].actorName).toBe('Kepala Bagian Umum UKRI');
    expect(rows[0].pengajuan?.unitKerja).toBe('HIMA SI');
  });

  it('forbids non-Kabiro roles from listing or acknowledging notifications', async () => {
    await expect(
      service.findForKabiro('user-1', Role.BAUM_STAFF),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.acknowledge('notif-1', 'user-1', Role.KABAG_UMUM),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('acknowledges notification idempotently, records audit log, and enforces ownership & existence', async () => {
    const mockLockedNotif = (value: object | null) => {
      managerNotifRepo.createQueryBuilder.mockReturnValueOnce({
        where: jest.fn().mockReturnThis(),
        setLock: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(value),
      });
    };

    mockLockedNotif(null);
    await expect(
      service.acknowledge('missing', 'kabiro-1', Role.KABIRO),
    ).rejects.toBeInstanceOf(NotFoundException);

    mockLockedNotif({
      id: 'notif-2',
      recipientId: 'kabiro-2',
      isAcknowledged: false,
    });
    await expect(
      service.acknowledge('notif-2', 'kabiro-1', Role.KABIRO),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const record = {
      id: 'notif-1',
      recipientId: 'kabiro-1',
      loanRequestId: 'req-1',
      decisionStatus: LoanRequestStatus.DISETUJUI,
      isAcknowledged: false,
      acknowledgedAt: null as Date | null,
      acknowledgedBy: null as string | null,
    };
    mockLockedNotif(record);
    const updated = await service.acknowledge('notif-1', 'kabiro-1', Role.KABIRO);
    expect(updated.isAcknowledged).toBe(true);
    expect(updated.acknowledgedAt).toBeInstanceOf(Date);
    expect(updated.acknowledgedBy).toBe('kabiro-1');
    expect(managerNotifRepo.save).toHaveBeenCalledTimes(1);
    expect(managerHistoryRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        loanRequestId: 'req-1',
        fromStatus: LoanRequestStatus.DISETUJUI,
        toStatus: LoanRequestStatus.DISETUJUI,
        actorId: 'kabiro-1',
        actorRole: Role.KABIRO,
        reason: 'Keputusan akhir diketahui oleh Kabiro Umum',
      }),
    );

    const originalDate = updated.acknowledgedAt;
    mockLockedNotif(updated);
    const again = await service.acknowledge('notif-1', 'kabiro-1', Role.KABIRO);
    expect(again.acknowledgedAt).toBe(originalDate);
    expect(managerNotifRepo.save).toHaveBeenCalledTimes(1);
    expect(managerHistoryRepo.save).toHaveBeenCalledTimes(1);
  });

  it('counts unacknowledged notifications only for KABIRO', async () => {
    notificationsRepo.count.mockResolvedValueOnce(4);
    const result = await service.countUnacknowledgedForKabiro(
      'kabiro-1',
      Role.KABIRO,
    );
    expect(result.unreadCount).toBe(4);
    expect(Number.isNaN(Date.parse(result.checkedAt))).toBe(false);
    expect(notificationsRepo.count).toHaveBeenCalledWith({
      where: { recipientId: 'kabiro-1', isAcknowledged: false },
    });

    await expect(
      service.countUnacknowledgedForKabiro('user-1', Role.BAUM_STAFF),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('notifyStatusChange notifies borrower and faculty TU on DIAJUKAN', async () => {
    managerUserRepo.findOne.mockResolvedValueOnce({
      id: 'stu-1',
      fakultasId: 'fac-fiksi',
    });
    managerUserRepo.find.mockResolvedValueOnce([{ id: 'tu-fiksi-1' }]);

    const saved = await service.notifyStatusChange(manager as never, {
      loanRequest: {
        id: 'req-1',
        userId: 'stu-1',
        unitKerja: 'HIMA SI',
        tanggalMulai: '2026-12-30',
        durasiHari: 2,
      } as never,
      toStatus: LoanRequestStatus.DIAJUKAN,
      actorId: 'stu-1',
      actorRole: Role.MAHASISWA,
      reason: null,
    });

    expect(saved).toHaveLength(2);
    expect(managerNotifRepo.save).toHaveBeenCalledWith([
      expect.objectContaining({
        recipientId: 'stu-1',
        type: NotificationType.PERUBAHAN_STATUS,
        decisionStatus: LoanRequestStatus.DIAJUKAN,
        isRead: false,
      }),
      expect.objectContaining({
        recipientId: 'tu-fiksi-1',
        type: NotificationType.PERUBAHAN_STATUS,
        decisionStatus: LoanRequestStatus.DIAJUKAN,
        isRead: false,
      }),
    ]);
  });

  it('notifyStatusChange notifies borrower and next-stage staff on DIVERIFIKASI_TU, DIPROSES_BAUM, and DITOLAK', async () => {
    managerUserRepo.find.mockResolvedValueOnce([{ id: 'baum-1' }]);
    const verified = await service.notifyStatusChange(manager as never, {
      loanRequest: {
        id: 'req-1',
        userId: 'stu-1',
        unitKerja: 'HIMA SI',
        tanggalMulai: '2026-12-30',
        durasiHari: 2,
      } as never,
      toStatus: LoanRequestStatus.DIVERIFIKASI_TU,
      actorId: 'tu-1',
      actorRole: Role.TU,
      reason: null,
    });
    expect(verified.map((r) => r.recipientId)).toEqual(['stu-1', 'baum-1']);

    managerUserRepo.find.mockResolvedValueOnce([{ id: 'kabag-1' }]);
    const processed = await service.notifyStatusChange(manager as never, {
      loanRequest: {
        id: 'req-1',
        userId: 'stu-1',
        unitKerja: 'HIMA SI',
        tanggalMulai: '2026-12-30',
        durasiHari: 2,
      } as never,
      toStatus: LoanRequestStatus.DIPROSES_BAUM,
      actorId: 'baum-1',
      actorRole: Role.BAUM_STAFF,
      reason: null,
    });
    expect(processed.map((r) => r.recipientId)).toEqual(['stu-1', 'kabag-1']);

    managerUserRepo.findOne.mockResolvedValueOnce({
      id: 'stu-1',
      fakultasId: 'fac-fiksi',
    });
    managerUserRepo.find.mockResolvedValueOnce([{ id: 'tu-fiksi-1' }]);
    const rejected = await service.notifyStatusChange(manager as never, {
      loanRequest: {
        id: 'req-1',
        userId: 'stu-1',
        unitKerja: 'HIMA SI',
        tanggalMulai: '2026-12-30',
        durasiHari: 2,
      } as never,
      toStatus: LoanRequestStatus.DITOLAK,
      actorId: 'kabag-1',
      actorRole: Role.KABAG_UMUM,
      reason: 'Ruang dipakai ujian',
    });
    expect(rejected).toHaveLength(2);
    expect(rejected[0].message).toContain('Ruang dipakai ujian');
  });

  it('supports findForUser, countUnreadForUser, markAsRead, and markAllAsRead for any role', async () => {
    notificationsRepo.find.mockResolvedValueOnce([]);
    await service.findForUser('stu-1', { unread: true });
    expect(notificationsRepo.find).toHaveBeenCalledWith({
      where: { recipientId: 'stu-1', isRead: true },
      order: { createdAt: 'DESC' },
    });

    notificationsRepo.count.mockResolvedValueOnce(2);
    const count = await service.countUnreadForUser('stu-1');
    expect(count.unreadCount).toBe(2);
    expect(notificationsRepo.count).toHaveBeenCalledWith({
      where: { recipientId: 'stu-1', isRead: false },
    });

    notificationsRepo.findOne.mockResolvedValueOnce(null);
    await expect(service.markAsRead('missing', 'stu-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    notificationsRepo.findOne.mockResolvedValueOnce({
      id: 'n-2',
      recipientId: 'stu-other',
      isRead: false,
    });
    await expect(service.markAsRead('n-2', 'stu-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    notificationsRepo.findOne.mockResolvedValueOnce({
      id: 'n-1',
      recipientId: 'stu-1',
      isRead: false,
      readAt: null,
    });
    const read = await service.markAsRead('n-1', 'stu-1');
    expect(read.isRead).toBe(true);
    expect(read.readAt).toBeInstanceOf(Date);

    notificationsRepo.update.mockResolvedValueOnce({ affected: 3 });
    const allRead = await service.markAllAsRead('stu-1');
    expect(allRead).toEqual({ updatedCount: 3 });
  });
});
