import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { Role } from '../common/enums/role.enum';
import { FacultiesService } from '../faculties/faculties.service';
import { CreateTuAccountDto } from './dto/create-tu-account.dto';
import { ListTuQueryDto } from './dto/list-tu-query.dto';
import { UpdateTuAccountDto } from './dto/update-tu-account.dto';
import { User } from './entities/user.entity';

const BCRYPT_SALT_ROUNDS = 12;

export interface TuAccountFacultyInfo {
  id: string;
  nama: string;
}

export interface TuAccountSummary {
  id: string;
  email: string;
  namaLengkap: string;
  role: Role;
  fakultasId: string | null;
  fakultas: TuAccountFacultyInfo | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly facultiesService: FacultiesService,
  ) {}

  /**
   * Cari user berdasarkan email.
   * Tidak menyertakan password dan hashedRefreshToken (select: false pada entity).
   */
  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { email } });
  }

  /**
   * Cari user berdasarkan email dan sertakan kolom password (hanya untuk proses auth).
   */
  async findByEmailWithPassword(email: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.email = :email', { email })
      .getOne();
  }

  /**
   * Cari user berdasarkan ID.
   */
  async findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { id } });
  }

  /**
   * Cari user berdasarkan ID dan sertakan hashedRefreshToken serta lastActivityAt
   * (untuk validasi sesi dan refresh token).
   */
  async findByIdWithRefreshToken(id: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.hashedRefreshToken')
      .addSelect('user.lastActivityAt')
      .where('user.id = :id', { id })
      .getOne();
  }

  /**
   * Buat user baru. Dipanggil dari AuthService setelah validasi dan hash password.
   */
  async create(data: Partial<User>): Promise<User> {
    const user = this.usersRepository.create(data);
    return this.usersRepository.save(user);
  }

  /**
   * Simpan hash refresh token ke DB beserta waktu aktivitas terakhir.
   * Saat logout / auto-logout (hashedRefreshToken = null), lastActivityAt ikut dihapus.
   */
  async updateRefreshToken(
    userId: string,
    hashedRefreshToken: string | null,
    lastActivityAt: Date | null = hashedRefreshToken ? new Date() : null,
  ): Promise<void> {
    await this.usersRepository.update(userId, {
      hashedRefreshToken,
      lastActivityAt,
    });
  }

  /**
   * Perbarui waktu aktivitas terakhir user untuk sliding idle session timeout.
   */
  async touchLastActivity(userId: string, now: Date = new Date()): Promise<void> {
    await this.usersRepository.update(userId, { lastActivityAt: now });
  }

  /**
   * Ambil profil user berdasarkan ID.
   * Digunakan untuk endpoint GET /users/me.
   * Melempar NotFoundException jika tidak ditemukan atau tidak aktif.
   */
  async getProfile(userId: string): Promise<User> {
    const user = await this.usersRepository.findOne({
      where: { id: userId, isActive: true },
    });
    if (!user) {
      throw new NotFoundException('Pengguna tidak ditemukan.');
    }
    return user;
  }

  /**
   * Daftar seluruh akun TU beserta info fakultasnya.
   * Dapat difilter berdasarkan fakultasId dan isActive.
   */
  async findAllTu(query: ListTuQueryDto = {}): Promise<TuAccountSummary[]> {
    const where: {
      role: Role;
      fakultasId?: string;
      isActive?: boolean;
    } = { role: Role.TU };

    if (query.fakultasId !== undefined) {
      where.fakultasId = query.fakultasId;
    }
    if (query.isActive !== undefined) {
      where.isActive = query.isActive;
    }

    const [users, faculties] = await Promise.all([
      this.usersRepository.find({
        where,
        order: { namaLengkap: 'ASC', email: 'ASC' },
      }),
      this.facultiesService.findAll(),
    ]);

    const facultyMap = new Map<string, TuAccountFacultyInfo>(
      faculties.map((f) => [f.id, { id: f.id, nama: f.nama }]),
    );

    return users.map((u) =>
      this.toTuSummary(
        u,
        u.fakultasId ? (facultyMap.get(u.fakultasId) ?? null) : null,
      ),
    );
  }

  /**
   * Detail satu akun TU berdasarkan ID.
   */
  async findTuById(id: string): Promise<TuAccountSummary> {
    const user = await this.findTuEntityOrFail(id);
    const faculty = user.fakultasId
      ? await this.facultiesService.findById(user.fakultasId)
      : null;

    return this.toTuSummary(
      user,
      faculty ? { id: faculty.id, nama: faculty.nama } : null,
    );
  }

  /**
   * Buat akun TU baru dan tetapkan ke fakultas tertentu oleh BAUM.
   */
  async createTuAccount(dto: CreateTuAccountDto): Promise<TuAccountSummary> {
    const faculty = await this.requireFaculty(dto.fakultasId);
    const normalizedEmail = dto.email.trim().toLowerCase();

    const existing = await this.findByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictException('Email sudah terdaftar di sistem.');
    }

    const hashedPassword = await bcrypt.hash(dto.password, BCRYPT_SALT_ROUNDS);
    const user = this.usersRepository.create({
      email: normalizedEmail,
      password: hashedPassword,
      namaLengkap: dto.namaLengkap.trim(),
      role: Role.TU,
      nim: null,
      fakultasId: faculty.id,
      programId: null,
      isActive: true,
    });

    const saved = await this.usersRepository.save(user);
    return this.toTuSummary(saved, { id: faculty.id, nama: faculty.nama });
  }

  /**
   * Ubah data akun TU atau tetapkan/pindahkan fakultas tugasnya.
   */
  async updateTuAccount(
    id: string,
    dto: UpdateTuAccountDto,
  ): Promise<TuAccountSummary> {
    const user = await this.findTuEntityOrFail(id);

    if (dto.fakultasId !== undefined) {
      await this.requireFaculty(dto.fakultasId);
      user.fakultasId = dto.fakultasId;
    }

    if (dto.namaLengkap !== undefined) {
      user.namaLengkap = dto.namaLengkap.trim();
    }

    if (dto.password !== undefined) {
      user.password = await bcrypt.hash(dto.password, BCRYPT_SALT_ROUNDS);
    }

    if (dto.isActive !== undefined) {
      user.isActive = dto.isActive;
      if (!dto.isActive) {
        user.hashedRefreshToken = null;
      }
    }

    const saved = await this.usersRepository.save(user);
    const faculty = saved.fakultasId
      ? await this.facultiesService.findById(saved.fakultasId)
      : null;

    return this.toTuSummary(
      saved,
      faculty ? { id: faculty.id, nama: faculty.nama } : null,
    );
  }

  /**
   * Aktifkan atau nonaktifkan akun TU.
   */
  async updateTuStatus(
    id: string,
    isActive: boolean,
  ): Promise<TuAccountSummary> {
    return this.updateTuAccount(id, { isActive });
  }

  private async findTuEntityOrFail(id: string): Promise<User> {
    const user = await this.usersRepository.findOne({
      where: { id, role: Role.TU },
    });
    if (!user) {
      throw new NotFoundException('Akun TU tidak ditemukan.');
    }
    return user;
  }

  private async requireFaculty(fakultasId: string) {
    const faculty = await this.facultiesService.findById(fakultasId);
    if (!faculty) {
      throw new BadRequestException('Fakultas tidak ditemukan.');
    }
    return faculty;
  }

  private toTuSummary(
    user: User,
    fakultas: TuAccountFacultyInfo | null,
  ): TuAccountSummary {
    return {
      id: user.id,
      email: user.email,
      namaLengkap: user.namaLengkap,
      role: user.role,
      fakultasId: user.fakultasId,
      fakultas,
      isActive: user.isActive,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
