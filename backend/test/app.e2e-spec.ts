import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module';
import { JwtAuthGuard } from './../src/auth/guards/jwt-auth.guard';
import { Role } from './../src/common/enums/role.enum';
import { User } from './../src/users/entities/user.entity';
import { UsersService } from './../src/users/users.service';

describe('HealthController (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    app.setGlobalPrefix('api/v1');

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    const reflector = app.get(Reflector);
    app.useGlobalGuards(new JwtAuthGuard(reflector));

    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /api/v1/health should return 200', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200)
      .expect({
        status: 'ok',
        service: 'baum-backend',
      });
  });

  it('GET /api/v1/labs?date=2026-12-30 dan GET /api/v1/rooms?date=2026-12-30 berjalan terhadap MySQL', async () => {
    const labsRes = await request(app.getHttpServer())
      .get('/api/v1/labs?date=2026-12-30')
      .expect(200);
    expect(Array.isArray(labsRes.body)).toBe(true);

    const roomsRes = await request(app.getHttpServer())
      .get('/api/v1/rooms?date=2026-12-30')
      .expect(200);
    expect(Array.isArray(roomsRes.body)).toBe(true);
  });

  it('BAUM dapat melihat daftar akun TU (/users/tu) dan mengakses dashboard (/dashboard) terhadap MySQL', async () => {
    await request(app.getHttpServer()).get('/api/v1/users/tu').expect(401);

    const jwtService = app.get(JwtService);
    const configService = app.get(ConfigService);
    const usersService = app.get(UsersService);
    const dataSource = app.get(DataSource);

    const testUser = await usersService.create({
      email: `e2e.baum.${Date.now()}@ukri.ac.id`,
      password: 'e2e-hashed-password-placeholder',
      namaLengkap: 'E2E BAUM Test',
      role: Role.BAUM_STAFF,
      nim: null,
      fakultasId: null,
      programId: null,
      hashedRefreshToken: 'e2e-active-refresh-hash',
      lastActivityAt: new Date(),
      isActive: true,
    });

    try {
      const accessToken = jwtService.sign(
        {
          sub: testUser.id,
          email: testUser.email,
          role: Role.BAUM_STAFF,
          fakultasId: null,
          programId: null,
        },
        { secret: configService.getOrThrow<string>('JWT_SECRET') },
      );

      const tuListRes = await request(app.getHttpServer())
        .get('/api/v1/users/tu')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(Array.isArray(tuListRes.body)).toBe(true);

      const dashboardRes = await request(app.getHttpServer())
        .get('/api/v1/dashboard')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      const dashBody = dashboardRes.body as Record<string, unknown>;
      expect(dashBody).toHaveProperty('ruangSedangDipakai');
      expect(dashBody).toHaveProperty('labSedangDipakai');
      expect(dashBody).toHaveProperty('pengajuanMelewatiBatasWaktu');
      expect(dashBody).toHaveProperty('jumlahMelewatiBatasWaktu');
    } finally {
      await dataSource.getRepository(User).delete({ id: testUser.id });
    }
  });
});
