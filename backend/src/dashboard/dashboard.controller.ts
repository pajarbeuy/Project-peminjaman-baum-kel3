import { createHash } from 'node:crypto';
import { Controller, Get, Headers, HttpStatus, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { DashboardService } from './dashboard.service';
import { apiErrorExample } from '../common/swagger/api-error-responses';

function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch) return false;
  return ifNoneMatch
    .split(',')
    .map((candidate) => candidate.trim().replace(/^W\//, ''))
    .includes(etag);
}

@ApiTags('Dashboard')
@ApiBearerAuth('access-token')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get()
  @ApiOperation({
    summary:
      'Ringkasan dashboard sesuai role (agregasi pengajuan DIKELUARKAN, sarana/barang terpakai, dan stok terbaru)',
  })
  @ApiResponse({
    status: 200,
    description:
      'Data dashboard sesuai role dan cakupan akses pengguna beserta generatedAt dan header ETag.',
    schema: {
      example: {
        role: 'BAUM_STAFF',
        ringkasanStatus: {
          DIVERIFIKASI_TU: 1,
          DIPROSES_BAUM: 1,
          DISETUJUI: 1,
          DIKELUARKAN: 2,
          SELESAI: 4,
          DITOLAK: 0,
        },
        pengajuanDikeluarkan: [],
        saranaSedangDipakai: [],
        barangSedangDipinjam: [],
        ringkasanStok: {
          totalJenisBarang: 1,
          totalUnitStok: 8,
          totalUnitDipinjam: 2,
          totalUnitTersedia: 6,
          jumlahBarangStokHabis: 0,
          stokTerbaru: [],
        },
        generatedAt: '2026-12-19T11:30:00.000Z',
      },
    },
  })
  @ApiResponse({
    status: 304,
    description: 'Data dashboard belum berubah sejak ETag terakhir.',
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(
    apiErrorExample(
      403,
      'Forbidden',
      'Akun TU tidak memiliki cakupan fakultas yang valid.',
      'Role tidak valid atau akun TU tidak memiliki cakupan fakultas.',
    ),
  )
  async getDashboard(
    @CurrentUser() user: JwtPayload,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = await this.service.getDashboard(user.sub, user.role);
    const etag = `"${createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 32)}"`;

    res.setHeader('Cache-Control', 'private, no-cache');
    res.setHeader('ETag', etag);

    if (etagMatches(ifNoneMatch, etag)) {
      res.status(HttpStatus.NOT_MODIFIED);
      return;
    }

    return {
      ...data,
      generatedAt: new Date().toISOString(),
    };
  }
}
