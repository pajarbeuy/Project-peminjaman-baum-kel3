import {
  CanActivate,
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
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role } from '../common/enums/role.enum';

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
      sub: req.headers['x-test-user-id'] ?? 'user-1',
      email: 'tester@ukri.ac.id',
      role: roleHeader as Role,
      fakultasId: null,
      programId: null,
    };
    return true;
  }
}

describe('NotificationsController (HTTP contract)', () => {
  let app: INestApplication<App>;
  let service: {
    findForUser: jest.Mock;
    countUnreadForUser: jest.Mock;
    markAsRead: jest.Mock;
    markAllAsRead: jest.Mock;
    acknowledge: jest.Mock;
  };

  beforeAll(async () => {
    service = {
      findForUser: jest.fn(),
      countUnreadForUser: jest.fn(),
      markAsRead: jest.fn(),
      markAllAsRead: jest.fn(),
      acknowledge: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [NotificationsController],
      providers: [
        { provide: NotificationsService, useValue: service },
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

  it('returns 401 when unauthenticated', async () => {
    await request(app.getHttpServer()).get('/api/v1/notifications').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/notifications/unread-count')
      .expect(401);
    await request(app.getHttpServer())
      .patch('/api/v1/notifications/read-all')
      .expect(401);
    await request(app.getHttpServer())
      .patch('/api/v1/notifications/notif-1/read')
      .expect(401);
    await request(app.getHttpServer())
      .patch('/api/v1/notifications/notif-1/acknowledge')
      .expect(401);
  });

  it.each([
    Role.MAHASISWA,
    Role.TU,
    Role.BAUM_STAFF,
    Role.KABAG_UMUM,
    Role.KABIRO,
  ])(
    'allows %s to list notifications, check unread count, and mark notifications as read',
    async (role) => {
      service.findForUser.mockResolvedValueOnce([]);
      await request(app.getHttpServer())
        .get('/api/v1/notifications?unread=true')
        .set('x-test-role', role)
        .set('x-test-user-id', `user-${role}`)
        .expect(200)
        .expect([]);
      expect(service.findForUser).toHaveBeenCalledWith(`user-${role}`, {
        unread: true,
        acknowledged: undefined,
      });

      const countPayload = {
        unreadCount: 2,
        checkedAt: '2026-12-19T12:00:00.000Z',
      };
      service.countUnreadForUser.mockResolvedValueOnce(countPayload);
      const countRes = await request(app.getHttpServer())
        .get('/api/v1/notifications/unread-count')
        .set('x-test-role', role)
        .set('x-test-user-id', `user-${role}`)
        .expect(200)
        .expect(countPayload);
      expect(countRes.headers['cache-control']).toBe('private, no-cache');

      service.markAsRead.mockResolvedValueOnce({ id: 'notif-1', isRead: true });
      await request(app.getHttpServer())
        .patch('/api/v1/notifications/notif-1/read')
        .set('x-test-role', role)
        .set('x-test-user-id', `user-${role}`)
        .expect(200);
      expect(service.markAsRead).toHaveBeenCalledWith(
        'notif-1',
        `user-${role}`,
      );

      service.markAllAsRead.mockResolvedValueOnce({ updatedCount: 2 });
      await request(app.getHttpServer())
        .patch('/api/v1/notifications/read-all')
        .set('x-test-role', role)
        .set('x-test-user-id', `user-${role}`)
        .expect(200)
        .expect({ updatedCount: 2 });
    },
  );

  it.each([Role.MAHASISWA, Role.TU, Role.BAUM_STAFF, Role.KABAG_UMUM])(
    'returns 403 for non-Kabiro role %s on acknowledge',
    async (role) => {
      await request(app.getHttpServer())
        .patch('/api/v1/notifications/notif-1/acknowledge')
        .set('x-test-role', role)
        .expect(403);
      expect(service.acknowledge).not.toHaveBeenCalled();
    },
  );

  it('returns 400 for invalid unread or acknowledged query parameter', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/notifications?unread=maybe')
      .set('x-test-role', Role.MAHASISWA)
      .expect(400);

    await request(app.getHttpServer())
      .get('/api/v1/notifications?acknowledged=maybe')
      .set('x-test-role', Role.KABIRO)
      .expect(400);
  });

  it('propagates 403 and 404 on markAsRead and acknowledge', async () => {
    service.markAsRead.mockRejectedValueOnce(
      new ForbiddenException('Milik pengguna lain.'),
    );
    await request(app.getHttpServer())
      .patch('/api/v1/notifications/notif-2/read')
      .set('x-test-role', Role.MAHASISWA)
      .expect(403);

    service.acknowledge.mockRejectedValueOnce(
      new NotFoundException('Notifikasi tidak ditemukan.'),
    );
    await request(app.getHttpServer())
      .patch('/api/v1/notifications/missing/acknowledge')
      .set('x-test-role', Role.KABIRO)
      .expect(404);
  });
});
