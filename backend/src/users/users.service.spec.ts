import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Role } from '../common/enums/role.enum';
import { FacultiesService } from '../faculties/faculties.service';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';

const FACULTY_FIKSI_ID = 'a1000000-0000-4000-8000-000000000001';
const FACULTY_FTI_ID = 'a1000000-0000-4000-8000-000000000002';
const TU_USER_ID = '550e8400-e29b-41d4-a716-446655440099';

function makeTuUser(overrides: Partial<User> = {}): User {
  return {
    id: TU_USER_ID,
    email: 'tu.fiksi@ukri.ac.id',
    password: 'hashed-password',
    namaLengkap: 'Staf TU FIKSI',
    role: Role.TU,
    nim: null,
    fakultasId: FACULTY_FIKSI_ID,
    programId: null,
    hashedRefreshToken: 'hashed-refresh',
    lastActivityAt: null,
    isActive: true,
    createdAt: new Date('2026-12-01T08:00:00.000Z'),
    updatedAt: new Date('2026-12-01T08:00:00.000Z'),
    ...overrides,
  };
}

describe('UsersService (TU management)', () => {
  let service: UsersService;
  let usersRepo: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let facultiesService: {
    findAll: jest.Mock;
    findById: jest.Mock;
  };

  beforeEach(async () => {
    usersRepo = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn((data: Partial<User>) => ({
        id: TU_USER_ID,
        createdAt: new Date('2026-12-19T13:00:00.000Z'),
        updatedAt: new Date('2026-12-19T13:00:00.000Z'),
        ...data,
      })),
      save: jest.fn((entity: User) => Promise.resolve(entity)),
      update: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    facultiesService = {
      findAll: jest.fn().mockResolvedValue([
        { id: FACULTY_FIKSI_ID, nama: 'Fakultas Fiksi' },
        { id: FACULTY_FTI_ID, nama: 'Fakultas FTI' },
      ]),
      findById: jest.fn((id: string) => {
        if (id === FACULTY_FIKSI_ID) {
          return Promise.resolve({ id: FACULTY_FIKSI_ID, nama: 'Fakultas Fiksi' });
        }
        if (id === FACULTY_FTI_ID) {
          return Promise.resolve({ id: FACULTY_FTI_ID, nama: 'Fakultas FTI' });
        }
        return Promise.resolve(null);
      }),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: usersRepo },
        { provide: FacultiesService, useValue: facultiesService },
      ],
    }).compile();

    service = moduleRef.get(UsersService);
  });

  describe('findAllTu', () => {
    it('mengembalikan daftar akun TU beserta info fakultas tanpa password/refreshToken', async () => {
      usersRepo.find.mockResolvedValue([makeTuUser()]);

      const result = await service.findAllTu({
        fakultasId: FACULTY_FIKSI_ID,
        isActive: true,
      });

      expect(usersRepo.find).toHaveBeenCalledWith({
        where: {
          role: Role.TU,
          fakultasId: FACULTY_FIKSI_ID,
          isActive: true,
        },
        order: { namaLengkap: 'ASC', email: 'ASC' },
      });
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        id: TU_USER_ID,
        email: 'tu.fiksi@ukri.ac.id',
        role: Role.TU,
        fakultasId: FACULTY_FIKSI_ID,
        fakultas: { id: FACULTY_FIKSI_ID, nama: 'Fakultas Fiksi' },
        isActive: true,
      });
      expect(result[0]).not.toHaveProperty('password');
      expect(result[0]).not.toHaveProperty('hashedRefreshToken');
    });
  });

  describe('findTuById', () => {
    it('melempar NotFoundException jika akun TU tidak ditemukan', async () => {
      usersRepo.findOne.mockResolvedValue(null);

      await expect(service.findTuById(TU_USER_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('createTuAccount', () => {
    it('menolak jika fakultasId tidak terdaftar (400)', async () => {
      await expect(
        service.createTuAccount({
          email: 'tu.baru@ukri.ac.id',
          password: 'Password123',
          namaLengkap: 'Staf TU Baru',
          fakultasId: '00000000-0000-4000-8000-000000000999',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('menolak jika email sudah terdaftar (409)', async () => {
      usersRepo.findOne.mockResolvedValue(makeTuUser());

      await expect(
        service.createTuAccount({
          email: 'TU.FIKSI@ukri.ac.id',
          password: 'Password123',
          namaLengkap: 'Staf TU Duplikat',
          fakultasId: FACULTY_FIKSI_ID,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('membuat akun TU baru dengan password ter-hash, role TU, dan fakultas terpasang', async () => {
      usersRepo.findOne.mockResolvedValue(null);

      const created = await service.createTuAccount({
        email: '  TU.Baru@ukri.ac.id ',
        password: 'Password123',
        namaLengkap: ' Staf TU FIKSI 2 ',
        fakultasId: FACULTY_FIKSI_ID,
      });

      const savedEntity = usersRepo.save.mock.calls[0][0] as User;
      expect(savedEntity.email).toBe('tu.baru@ukri.ac.id');
      expect(savedEntity.namaLengkap).toBe('Staf TU FIKSI 2');
      expect(savedEntity.role).toBe(Role.TU);
      expect(savedEntity.fakultasId).toBe(FACULTY_FIKSI_ID);
      expect(savedEntity.nim).toBeNull();
      expect(savedEntity.programId).toBeNull();
      expect(await bcrypt.compare('Password123', savedEntity.password)).toBe(
        true,
      );
      expect(created.fakultas).toEqual({
        id: FACULTY_FIKSI_ID,
        nama: 'Fakultas Fiksi',
      });
      expect(created).not.toHaveProperty('password');
    });
  });

  describe('updateTuAccount & updateTuStatus', () => {
    it('memindahkan fakultas TU dan memvalidasi fakultas tujuan', async () => {
      usersRepo.findOne.mockResolvedValue(makeTuUser());

      const updated = await service.updateTuAccount(TU_USER_ID, {
        fakultasId: FACULTY_FTI_ID,
        namaLengkap: 'Staf TU FTI Baru',
      });

      expect(updated.fakultasId).toBe(FACULTY_FTI_ID);
      expect(updated.fakultas).toEqual({
        id: FACULTY_FTI_ID,
        nama: 'Fakultas FTI',
      });
      expect(updated.namaLengkap).toBe('Staf TU FTI Baru');
    });

    it('menolak pemindahan jika fakultas baru tidak ada (400)', async () => {
      usersRepo.findOne.mockResolvedValue(makeTuUser());

      await expect(
        service.updateTuAccount(TU_USER_ID, {
          fakultasId: '00000000-0000-4000-8000-000000000999',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('menonaktifkan akun TU dan menghapus hashedRefreshToken', async () => {
      const entity = makeTuUser({ hashedRefreshToken: 'active-refresh-hash' });
      usersRepo.findOne.mockResolvedValue(entity);

      const updated = await service.updateTuStatus(TU_USER_ID, false);

      expect(updated.isActive).toBe(false);
      expect(entity.hashedRefreshToken).toBeNull();
    });
  });
});
