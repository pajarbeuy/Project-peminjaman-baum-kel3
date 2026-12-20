import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { Role } from '../common/enums/role.enum';
import { apiErrorExample } from '../common/swagger/api-error-responses';
import { CreateTuAccountDto } from './dto/create-tu-account.dto';
import { ListTuQueryDto } from './dto/list-tu-query.dto';
import { UpdateTuAccountDto } from './dto/update-tu-account.dto';
import { UpdateTuStatusDto } from './dto/update-tu-status.dto';
import type { User } from './entities/user.entity';
import { TuAccountSummary, UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Ambil profil user yang sedang login' })
  @ApiResponse({
    status: 200,
    description: 'Profil berhasil diambil.',
    schema: {
      example: {
        id: '550e8400-e29b-41d4-a716-446655440010',
        namaLengkap: 'Mahasiswa Sistem Informasi',
        email: 'mahasiswa@ukri.ac.id',
        role: 'MAHASISWA',
        nim: '2024001001',
        fakultasId: 'a1000000-0000-4000-8000-000000000001',
        programId: '550e8400-e29b-41d4-a716-446655440020',
        isActive: true,
        createdAt: '2026-12-01T08:00:00.000Z',
      },
    },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Tidak terautentikasi.'))
  getMe(@CurrentUser() user: JwtPayload): Promise<User> {
    return this.usersService.getProfile(user.sub);
  }

  @Get('tu')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF, Role.KABAG_UMUM)
  @ApiOperation({
    summary: 'Daftar akun TU beserta fakultas tugasnya (khusus BAUM)',
  })
  @ApiQuery({
    name: 'fakultasId',
    required: false,
    example: 'a1000000-0000-4000-8000-000000000001',
    description: 'Filter berdasarkan UUID fakultas.',
  })
  @ApiQuery({
    name: 'isActive',
    required: false,
    example: true,
    description: 'Filter berdasarkan status aktif (true/false).',
  })
  @ApiResponse({
    status: 200,
    description: 'Daftar akun TU berhasil diambil.',
    schema: {
      example: [
        {
          id: '550e8400-e29b-41d4-a716-446655440099',
          email: 'tu.fiksi@ukri.ac.id',
          namaLengkap: 'Staf TU FIKSI',
          role: 'TU',
          fakultasId: 'a1000000-0000-4000-8000-000000000001',
          fakultas: {
            id: 'a1000000-0000-4000-8000-000000000001',
            nama: 'Fakultas Fiksi',
          },
          isActive: true,
          createdAt: '2026-12-01T08:00:00.000Z',
          updatedAt: '2026-12-01T08:00:00.000Z',
        },
      ],
    },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Tidak terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Forbidden resource', 'Hanya BAUM_STAFF atau KABAG_UMUM.'))
  listTuAccounts(@Query() query: ListTuQueryDto): Promise<TuAccountSummary[]> {
    return this.usersService.findAllTu(query);
  }

  @Get('tu/:id')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF, Role.KABAG_UMUM)
  @ApiOperation({ summary: 'Detail akun TU berdasarkan ID (khusus BAUM)' })
  @ApiParam({ name: 'id', description: 'UUID akun TU' })
  @ApiResponse({
    status: 200,
    description: 'Detail akun TU berhasil diambil.',
  })
  @ApiResponse(apiErrorExample(400, 'Bad Request', 'Validation failed (uuid is expected)', 'ID bukan UUID valid.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Forbidden resource', 'Hanya BAUM_STAFF atau KABAG_UMUM.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Akun TU tidak ditemukan.', 'Akun TU tidak ditemukan.'))
  getTuAccount(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TuAccountSummary> {
    return this.usersService.findTuById(id);
  }

  @Post('tu')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF, Role.KABAG_UMUM)
  @ApiOperation({
    summary: 'Buat akun TU baru dan tetapkan ke fakultas (khusus BAUM)',
  })
  @ApiBody({ type: CreateTuAccountDto })
  @ApiResponse({
    status: 201,
    description: 'Akun TU berhasil dibuat.',
    schema: {
      example: {
        id: '550e8400-e29b-41d4-a716-446655440100',
        email: 'tu.fiksi.baru@ukri.ac.id',
        namaLengkap: 'Staf TU FIKSI 2',
        role: 'TU',
        fakultasId: 'a1000000-0000-4000-8000-000000000001',
        fakultas: {
          id: 'a1000000-0000-4000-8000-000000000001',
          nama: 'Fakultas Fiksi',
        },
        isActive: true,
        createdAt: '2026-12-19T13:00:00.000Z',
        updatedAt: '2026-12-19T13:00:00.000Z',
      },
    },
  })
  @ApiResponse(apiErrorExample(400, 'Bad Request', 'Fakultas tidak ditemukan.', 'Data tidak valid atau fakultas tidak ditemukan.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Forbidden resource', 'Hanya BAUM_STAFF atau KABAG_UMUM.'))
  @ApiResponse(apiErrorExample(409, 'Conflict', 'Email sudah terdaftar di sistem.', 'Email sudah digunakan.'))
  createTuAccount(
    @Body() dto: CreateTuAccountDto,
  ): Promise<TuAccountSummary> {
    return this.usersService.createTuAccount(dto);
  }

  @Patch('tu/:id')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF, Role.KABAG_UMUM)
  @ApiOperation({
    summary: 'Ubah data akun TU atau tetapkan/pindahkan fakultasnya (khusus BAUM)',
  })
  @ApiParam({ name: 'id', description: 'UUID akun TU' })
  @ApiBody({ type: UpdateTuAccountDto })
  @ApiResponse({
    status: 200,
    description: 'Akun TU berhasil diperbarui.',
  })
  @ApiResponse(apiErrorExample(400, 'Bad Request', 'Fakultas tidak ditemukan.', 'Input atau fakultas tidak valid.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Forbidden resource', 'Hanya BAUM_STAFF atau KABAG_UMUM.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Akun TU tidak ditemukan.', 'Akun TU tidak ditemukan.'))
  updateTuAccount(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTuAccountDto,
  ): Promise<TuAccountSummary> {
    return this.usersService.updateTuAccount(id, dto);
  }

  @Patch('tu/:id/status')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF, Role.KABAG_UMUM)
  @ApiOperation({
    summary: 'Aktifkan atau nonaktifkan akun TU (khusus BAUM)',
  })
  @ApiParam({ name: 'id', description: 'UUID akun TU' })
  @ApiBody({ type: UpdateTuStatusDto })
  @ApiResponse({
    status: 200,
    description: 'Status akun TU berhasil diperbarui.',
  })
  @ApiResponse(apiErrorExample(400, 'Bad Request', 'isActive harus berupa boolean.', 'Body tidak valid.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Forbidden resource', 'Hanya BAUM_STAFF atau KABAG_UMUM.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Akun TU tidak ditemukan.', 'Akun TU tidak ditemukan.'))
  updateTuStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTuStatusDto,
  ): Promise<TuAccountSummary> {
    return this.usersService.updateTuStatus(id, dto.isActive);
  }
}
