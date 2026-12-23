import {
  Controller,
  Get,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import request from 'supertest';
import { App } from 'supertest/types';
import { Role } from '../common/enums/role.enum';
import { FacultiesService } from '../faculties/faculties.service';
import { ProgramsService } from '../programs/programs.service';
import { UsersService } from '../users/users.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { JwtRefreshStrategy } from './strategies/jwt-refresh.strategy';
import { JwtStrategy } from './strategies/jwt.strategy';
import { isSessionIdleExpired } from './utils/session-idle.util';

const ACCESS_SECRET = 'test-access-secret-1234567890';
const REFRESH_SECRET = 'test-refresh-secret-0987654321';

@Controller('session-probe')
class SessionProbeController {
  @Get()
  ping() {
    return { ok: true };
  }
}

describe('Sliding 10-minute idle session & refresh (QA-2026-02)', () => {
  let app: INestApplication<App>;
  let authService: AuthService;
  let jwtStrategy: JwtStrategy;
  let storedRefreshHash: string | null = null;
  let storedLastActivityAt: Date | null = null;
  let userActive = true;
  let touchSpy: jest.Mock;
  let updateRefreshSpy: jest.Mock;

  const mockUser = {
    id: '550e8400-e29b-41d4-a716-446655440010',
    email: 'mhs@ukri.ac.id',
    namaLengkap: 'Mahasiswa Uji',
    role: Role.MAHASISWA,
    nim: '2024001',
    fakultasId: 'a1000000-0000-4000-8000-000000000001',
    programId: 'b1000000-0000-4000-8000-000000000001',
    isActive: true,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
  };

  beforeAll(async () => {
    touchSpy = jest.fn(async (_id: string, now: Date) => {
      storedLastActivityAt = now;
    });
    updateRefreshSpy = jest.fn(
      async (
        _id: string,
        hash: string | null,
        lastActivityAt: Date | null = hash ? new Date() : null,
      ) => {
        storedRefreshHash = hash;
        storedLastActivityAt = lastActivityAt;
      },
    );

    const usersServiceMock = {
      findByIdWithRefreshToken: jest.fn(async () => ({
        ...mockUser,
        isActive: userActive,
        hashedRefreshToken: storedRefreshHash,
        lastActivityAt: storedLastActivityAt,
      })),
      updateRefreshToken: updateRefreshSpy,
      touchLastActivity: touchSpy,
      getProfile: jest.fn(async () => ({
        ...mockUser,
        isActive: userActive,
      })),
    };

    const configServiceMock = {
      getOrThrow: jest.fn((key: string) => {
        if (key === 'JWT_SECRET') return ACCESS_SECRET;
        if (key === 'JWT_REFRESH_SECRET') return REFRESH_SECRET;
        throw new Error(`Unexpected config key: ${key}`);
      }),
      get: jest.fn((key: string) => {
        if (key === 'JWT_SECRET') return ACCESS_SECRET;
        if (key === 'JWT_REFRESH_SECRET') return REFRESH_SECRET;
        return undefined;
      }),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule, JwtModule.register({})],
      controllers: [AuthController, SessionProbeController],
      providers: [
        AuthService,
        JwtStrategy,
        JwtRefreshStrategy,
        { provide: UsersService, useValue: usersServiceMock },
        { provide: ConfigService, useValue: configServiceMock },
        { provide: FacultiesService, useValue: {} },
        { provide: ProgramsService, useValue: {} },
      ],
    }).compile();

    authService = moduleRef.get(AuthService);
    jwtStrategy = moduleRef.get(JwtStrategy);
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalGuards(new JwtAuthGuard(app.get(Reflector)));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    storedRefreshHash = null;
    storedLastActivityAt = null;
    userActive = true;
    jest.clearAllMocks();
  });

  it('tidak logout jika masih ada aktivitas dalam 10 menit dan memperpanjang lastActivityAt', async () => {
    const tokens = await authService['generateAndSaveTokens'](mockUser.id, {
      sub: mockUser.id,
      email: mockUser.email,
      role: mockUser.role,
      fakultasId: mockUser.fakultasId,
      programId: mockUser.programId,
    });

    // Simulasikan aktivitas terakhir 9 menit lalu (< 10 menit)
    storedLastActivityAt = new Date(Date.now() - 9 * 60_000);

    await request(app.getHttpServer())
      .get('/api/v1/session-probe')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .expect(200)
      .expect({ ok: true });

    expect(touchSpy).toHaveBeenCalledTimes(1);
    expect(storedLastActivityAt.getTime()).toBeGreaterThan(
      Date.now() - 10_000,
    );
  });

  it('otomatis logout (401 dan hapus sesi) jika tidak ada aktivitas lebih dari 10 menit', async () => {
    const tokens = await authService['generateAndSaveTokens'](mockUser.id, {
      sub: mockUser.id,
      email: mockUser.email,
      role: mockUser.role,
      fakultasId: mockUser.fakultasId,
      programId: mockUser.programId,
    });

    // Simulasikan idle 11 menit (> 10 menit)
    storedLastActivityAt = new Date(Date.now() - 11 * 60_000);

    await request(app.getHttpServer())
      .get('/api/v1/session-probe')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .expect(401);

    // Sesi di DB harus otomatis dibersihkan
    expect(storedRefreshHash).toBeNull();
    expect(storedLastActivityAt).toBeNull();
  });

  it('background poll (x-background-poll: true) tidak memperpanjang idle timeout', async () => {
    await authService['generateAndSaveTokens'](mockUser.id, {
      sub: mockUser.id,
      email: mockUser.email,
      role: mockUser.role,
      fakultasId: mockUser.fakultasId,
      programId: mockUser.programId,
    });

    const nineMinAgo = new Date(Date.now() - 9 * 60_000);
    storedLastActivityAt = nineMinAgo;

    const fakeReq = {
      headers: { 'x-background-poll': 'true' },
    } as unknown as Request;

    await jwtStrategy.validate(fakeReq, {
      sub: mockUser.id,
      email: mockUser.email,
      role: mockUser.role,
      fakultasId: mockUser.fakultasId,
      programId: mockUser.programId,
    });

    expect(touchSpy).not.toHaveBeenCalled();
    expect(storedLastActivityAt).toBe(nineMinAgo);
  });

  it('POST /api/v1/auth/refresh berhasil saat aktif, menolak token lama setelah rotasi, dan menolak jika idle > 10 menit', async () => {
    const tokens1 = await authService['generateAndSaveTokens'](mockUser.id, {
      sub: mockUser.id,
      email: mockUser.email,
      role: mockUser.role,
      fakultasId: mockUser.fakultasId,
      programId: mockUser.programId,
    });

    await new Promise((r) => setTimeout(r, 1100));

    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${tokens1.refreshToken}`)
      .expect(200);

    const rotated = refreshRes.body as {
      accessToken: string;
      refreshToken: string;
    };

    // Token lama ditolak setelah rotasi
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${tokens1.refreshToken}`)
      .expect(401);

    // Simulasikan idle 11 menit -> refresh token baru juga ditolak & sesi dihapus
    storedLastActivityAt = new Date(Date.now() - 11 * 60_000);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${rotated.refreshToken}`)
      .expect(401);
    expect(storedRefreshHash).toBeNull();
  });

  it('isSessionIdleExpired mengembalikan true tepat setelah > 10 menit', () => {
    const now = new Date('2026-12-22T10:10:01.000Z');
    const exact10m = new Date('2026-12-22T10:00:01.000Z');
    const over10m = new Date('2026-12-22T10:00:00.000Z');

    expect(isSessionIdleExpired(exact10m, now)).toBe(false);
    expect(isSessionIdleExpired(over10m, now)).toBe(true);
    expect(isSessionIdleExpired(null, now)).toBe(false);
  });

  it('logout langsung membatalkan accessToken dan menolak token kedaluwarsa', async () => {
    const tokens = await authService['generateAndSaveTokens'](mockUser.id, {
      sub: mockUser.id,
      email: mockUser.email,
      role: mockUser.role,
      fakultasId: mockUser.fakultasId,
      programId: mockUser.programId,
    });

    await authService.logout(mockUser.id);
    await request(app.getHttpServer())
      .get('/api/v1/session-probe')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .expect(401);

    const jwtService = new JwtService({});
    const expiredRefresh = await jwtService.signAsync(
      { sub: mockUser.id, email: mockUser.email, role: mockUser.role },
      { secret: REFRESH_SECRET, expiresIn: '-1s' },
    );
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${expiredRefresh}`)
      .expect(401);

    await expect(
      authService.refreshTokens(mockUser.id, 'invalid-token'),
    ).rejects.toThrow(UnauthorizedException);
  });
});
