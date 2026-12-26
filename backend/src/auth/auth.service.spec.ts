import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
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

const ACCESS_SECRET = 'test-access-secret-1234567890';
const REFRESH_SECRET = 'test-refresh-secret-0987654321';

describe('AuthController & AuthService refresh flow (BUG-02)', () => {
  let app: INestApplication<App>;
  let authService: AuthService;
  let storedRefreshHash: string | null = null;
  let userActive = true;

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
    const usersServiceMock = {
      findByIdWithRefreshToken: jest.fn(async () => ({
        ...mockUser,
        isActive: userActive,
        hashedRefreshToken: storedRefreshHash,
        lastActivityAt: new Date(),
      })),
      updateRefreshToken: jest.fn(async (_id: string, hash: string | null) => {
        storedRefreshHash = hash;
      }),
      touchLastActivity: jest.fn(async () => undefined),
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
      controllers: [AuthController],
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
    userActive = true;
  });

  it('POST /api/v1/auth/refresh menerima refresh token valid (200), merotasi token, dan menolak token lama (401)', async () => {
    const tokens1 = await authService['generateAndSaveTokens'](mockUser.id, {
      sub: mockUser.id,
      email: mockUser.email,
      role: mockUser.role,
      fakultasId: mockUser.fakultasId,
      programId: mockUser.programId,
    });

    // Tunggu 1.1 detik agar iat/exp berbeda pada JWT kedua (>72 byte dari awal JWT)
    await new Promise((r) => setTimeout(r, 1100));

    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${tokens1.refreshToken}`)
      .expect(200);

    const rotated = refreshRes.body as {
      accessToken: string;
      refreshToken: string;
    };
    expect(typeof rotated.accessToken).toBe('string');
    expect(typeof rotated.refreshToken).toBe('string');
    expect(rotated.refreshToken).not.toBe(tokens1.refreshToken);

    // Token lama yang sudah dirotasi harus ditolak (401)
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${tokens1.refreshToken}`)
      .expect(401);

    // Token baru harus tetap diterima (200)
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${rotated.refreshToken}`)
      .expect(200);
  });

  it('menolak refresh jika user nonaktif atau token kedaluwarsa', async () => {
    const tokens = await authService['generateAndSaveTokens'](mockUser.id, {
      sub: mockUser.id,
      email: mockUser.email,
      role: mockUser.role,
      fakultasId: mockUser.fakultasId,
      programId: mockUser.programId,
    });

    userActive = false;
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${tokens.refreshToken}`)
      .expect(401);

    userActive = true;
    const jwtService = new JwtService({});
    const expiredToken = await jwtService.signAsync(
      { sub: mockUser.id, email: mockUser.email, role: mockUser.role },
      { secret: REFRESH_SECRET, expiresIn: '-1s' },
    );
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${expiredToken}`)
      .expect(401);

    await expect(
      authService.refreshTokens(mockUser.id, 'token-tidak-cocok'),
    ).rejects.toThrow(UnauthorizedException);
  });
});
