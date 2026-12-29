import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { ItemsService } from './items.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role } from '../common/enums/role.enum';
import { CreateItemDto } from './dto/create-item.dto';
import { UpdateItemDto } from './dto/update-item.dto';
import { apiErrorExample } from '../common/swagger/api-error-responses';

@ApiTags('Items')
@Controller('items')
export class ItemsController {
  constructor(private readonly service: ItemsService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Daftar barang aktif dan stok fisik saat ini',
    description:
      'Mengembalikan stok fisik saat ini (stokTersedia = totalStok - jumlahDipinjam) tanpa memperhitungkan reservasi per tanggal.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Daftar barang aktif beserta stokTersedia (stok fisik saat ini).',
    schema: {
      example: [
        {
          id: '550e8400-e29b-41d4-a716-446655440001',
          kode: 'BRG-PRO-001',
          nama: 'Proyektor',
          kategori: 'Elektronik',
          totalStok: 8,
          jumlahDipinjam: 2,
          isActive: true,
          stokTersedia: 6,
        },
      ],
    },
  })
  findAll() {
    return this.service.findAll();
  }

  @Public()
  @Get('availability')
  @ApiOperation({
    summary:
      'Cek ketersediaan stok barang pada tanggal tertentu (rumus K-01 Opsi A)',
    description:
      'Menghitung stokTersedia pada tanggal dipilih = max(0, totalStok - jumlahDipinjam - reservasiPada(date)), dengan reservasi mencakup status DIAJUKAN, DIVERIFIKASI_TU, DIPROSES_BAUM, dan DISETUJUI.',
  })
  @ApiQuery({ name: 'date', required: true, example: '2026-12-30' })
  @ApiResponse({
    status: 200,
    description:
      'Daftar stok tersedia pada tanggal yang diminta (stokTersedia = sisa kuota reservasi tanggal tersebut).',
    schema: {
      example: [
        {
          id: '550e8400-e29b-41d4-a716-446655440001',
          kode: 'BRG-PRO-001',
          nama: 'Proyektor',
          kategori: 'Elektronik',
          totalStok: 8,
          jumlahDipinjam: 2,
          jumlahTerpakai: 1,
          stokTersedia: 5,
        },
      ],
    },
  })
  @ApiResponse(
    apiErrorExample(
      400,
      'Bad Request',
      'Format tanggal harus YYYY-MM-DD.',
      'Format tanggal tidak valid.',
    ),
  )
  availability(@Query('date') date: string) {
    return this.service.findAvailability(date);
  }

  @Get('movements')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Riwayat pergerakan stok barang (khusus BAUM_STAFF)' })
  @ApiResponse({
    status: 200,
    description: 'Daftar pergerakan stok (KELUAR/KEMBALI).',
    schema: {
      example: [
        {
          id: '550e8400-e29b-41d4-a716-446655440099',
          itemId: '550e8400-e29b-41d4-a716-446655440001',
          loanRequestId: '550e8400-e29b-41d4-a716-446655440010',
          jenis: 'KELUAR',
          jumlah: 2,
          actorId: '550e8400-e29b-41d4-a716-446655440020',
          kondisi: null,
          createdAt: '2026-12-19T08:00:00.000Z',
        },
      ],
    },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(
    apiErrorExample(
      403,
      'Forbidden',
      'Anda tidak memiliki akses untuk melakukan tindakan ini.',
      'Hanya untuk role BAUM_STAFF.',
    ),
  )
  movements() {
    return this.service.movementsList();
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Detail barang aktif berdasarkan ID' })
  @ApiParam({ name: 'id', description: 'UUID barang' })
  @ApiResponse({
    status: 200,
    description: 'Detail barang ditemukan.',
    schema: {
      example: {
        id: '550e8400-e29b-41d4-a716-446655440001',
        kode: 'BRG-PRO-001',
        nama: 'Proyektor',
        kategori: 'Elektronik',
        totalStok: 8,
        jumlahDipinjam: 2,
        isActive: true,
      },
    },
  })
  @ApiResponse(
    apiErrorExample(404, 'Not Found', 'Barang tidak ditemukan.', 'Barang tidak ditemukan.'),
  )
  findOne(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Post()
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Tambah barang inventaris baru (khusus BAUM_STAFF)' })
  @ApiResponse({ status: 201, description: 'Barang berhasil ditambahkan.' })
  @ApiResponse(
    apiErrorExample(400, 'Bad Request', ['kode should not be empty'], 'Payload tidak valid.'),
  )
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(
    apiErrorExample(
      403,
      'Forbidden',
      'Anda tidak memiliki akses untuk melakukan tindakan ini.',
      'Hanya untuk role BAUM_STAFF.',
    ),
  )
  @ApiResponse(
    apiErrorExample(409, 'Conflict', 'Kode barang sudah digunakan.', 'Kode barang duplikat.'),
  )
  create(@Body() dto: CreateItemDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Perbarui data atau total stok barang (khusus BAUM_STAFF)' })
  @ApiParam({ name: 'id', description: 'UUID barang' })
  @ApiResponse({ status: 200, description: 'Barang berhasil diperbarui.' })
  @ApiResponse(apiErrorExample(400, 'Bad Request', ['totalStok must not be less than 0'], 'Payload tidak valid.'))
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Anda tidak memiliki akses untuk melakukan tindakan ini.', 'Hanya untuk role BAUM_STAFF.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Barang tidak ditemukan.', 'Barang tidak ditemukan.'))
  @ApiResponse(
    apiErrorExample(
      409,
      'Conflict',
      'Total stok tidak boleh lebih kecil dari jumlah yang sedang dipinjam.',
      'Total stok lebih kecil dari jumlah dipinjam.',
    ),
  )
  update(@Param('id') id: string, @Body() dto: UpdateItemDto) {
    return this.service.update(id, dto);
  }

  @Patch(':id/deactivate')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Nonaktifkan barang inventaris (khusus BAUM_STAFF)' })
  @ApiParam({ name: 'id', description: 'UUID barang' })
  @ApiResponse({ status: 200, description: 'Barang berhasil dinonaktifkan.' })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Anda tidak memiliki akses untuk melakukan tindakan ini.', 'Hanya untuk role BAUM_STAFF.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Barang tidak ditemukan.', 'Barang tidak ditemukan.'))
  deactivate(@Param('id') id: string) {
    return this.service.deactivate(id);
  }
}
