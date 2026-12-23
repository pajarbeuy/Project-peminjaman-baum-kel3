import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role } from '../common/enums/role.enum';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

const FACULTY_FIKSI_ID = 'a1000000-0000-4000-8000-000000000001';
const TU_USER_ID = '550e8400-e29b-41d4-a716-446655440099';

class TestJwtAuthGuard implements CanActivate {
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

describe('UsersController (HTTP contract)', () => {
  let app: INestApplication<App>;
  let service: {
    getProfile: jest.Mock;
    findAllTu: jest.Mock;
    findTuById: jest.Mock;
    createTuAccount: jest.Mock;
    updateTuAccount: jest.Mock;
    updateTuStatus: jest.Mock;
  };

  beforeAll(async () => {
    service = {
      getProfile: jest.fn(),
      findAllTu: jest.fn(),
      findTuById: jest.fn(),
      createTuAccount: jest.fn(),
      updateTuAccount: jest.fn(),
      updateTuStatus: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        { provide: UsersService, useValue: service },
        RolesGuard,
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(TestJwtAuthGuard)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('GET /api/v1/users/me dapat diakses role apa pun yang login', async () => {
    service.getProfile.mockResolvedValue({ id: 'user-1', role: Role.MAHASISWA });

    const res = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('x-test-role', Role.MAHASISWA)
      .expect(200);

    expect(res.body).toEqual({ id: 'user-1', role: Role.MAHASISWA });
  });

  it('GET /api/v1/users/tu menolak MAHASISWA, TU, dan KABIRO dengan 403', async () => {
    for (const role of [Role.MAHASISWA, Role.TU, Role.KABIRO]) {
      await request(app.getHttpServer())
        .get('/api/v1/users/tu')
        .set('x-test-role', role)
        .expect(403);
    }
    expect(service.findAllTu).not.toHaveBeenCalled();
  });

  it('GET /api/v1/users/tu mengizinkan BAUM_STAFF dan KABAG_UMUM dengan filter query', async () => {
    service.findAllTu.mockResolvedValue([]);

    await request(app.getHttpServer())
      .get(`/api/v1/users/tu?fakultasId=${FACULTY_FIKSI_ID}&isActive=true`)
      .set('x-test-role', Role.BAUM_STAFF)
      .expect(200);

    expect(service.findAllTu).toHaveBeenCalledWith({
      fakultasId: FACULTY_FIKSI_ID,
      isActive: true,
    });

    await request(app.getHttpServer())
      .get('/api/v1/users/tu')
      .set('x-test-role', Role.KABAG_UMUM)
      .expect(200);
  });

  it('POST /api/v1/users/tu memvalidasi DTO dan membuat akun TU untuk BAUM_STAFF', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/users/tu')
      .set('x-test-role', Role.BAUM_STAFF)
      .send({
        email: 'bukan-email',
        password: '123',
        namaLengkap: '',
        fakultasId: 'bukan-uuid',
      })
      .expect(400);

    const payload = {
      email: 'tu.baru@ukri.ac.id',
      password: 'Password123',
      namaLengkap: 'Staf TU FIKSI 2',
      fakultasId: FACULTY_FIKSI_ID,
    };
    service.createTuAccount.mockResolvedValue({
      id: TU_USER_ID,
      email: payload.email,
      namaLengkap: payload.namaLengkap,
      role: Role.TU,
      fakultasId: FACULTY_FIKSI_ID,
      fakultas: { id: FACULTY_FIKSI_ID, nama: 'Fakultas Fiksi' },
      isActive: true,
    });

    const res = await request(app.getHttpServer())
      .post('/api/v1/users/tu')
      .set('x-test-role', Role.BAUM_STAFF)
      .send(payload)
      .expect(201);

    expect(service.createTuAccount).toHaveBeenCalledWith(payload);
    expect(res.body).toMatchObject({
      id: TU_USER_ID,
      role: Role.TU,
      fakultasId: FACULTY_FIKSI_ID,
    });
  });

  it('PATCH /api/v1/users/tu/:id menolak UUID invalid (400) dan meneruskan update valid (200)', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/users/tu/bukan-uuid')
      .set('x-test-role', Role.BAUM_STAFF)
      .send({ fakultasId: FACULTY_FIKSI_ID })
      .expect(400);

    service.updateTuAccount.mockResolvedValue({
      id: TU_USER_ID,
      fakultasId: FACULTY_FIKSI_ID,
    });

    await request(app.getHttpServer())
      .patch(`/api/v1/users/tu/${TU_USER_ID}`)
      .set('x-test-role', Role.KABAG_UMUM)
      .send({ fakultasId: FACULTY_FIKSI_ID })
      .expect(200);

    expect(service.updateTuAccount).toHaveBeenCalledWith(TU_USER_ID, {
      fakultasId: FACULTY_FIKSI_ID,
    });
  });

  it('PATCH /api/v1/users/tu/:id/status memvalidasi boolean dan memanggil updateTuStatus', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/users/tu/${TU_USER_ID}/status`)
      .set('x-test-role', Role.BAUM_STAFF)
      .send({ isActive: 'bukan-boolean' })
      .expect(400);

    service.updateTuStatus.mockResolvedValue({
      id: TU_USER_ID,
      isActive: false,
    });

    await request(app.getHttpServer())
      .patch(`/api/v1/users/tu/${TU_USER_ID}/status`)
      .set('x-test-role', Role.BAUM_STAFF)
      .send({ isActive: false })
      .expect(200);

    expect(service.updateTuStatus).toHaveBeenCalledWith(TU_USER_ID, false);
  });
});
