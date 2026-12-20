import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { Role } from '../common/enums/role.enum';
import { AuditService } from './audit.service';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';
import { apiErrorExample } from '../common/swagger/api-error-responses';

@ApiTags('Audit Logs')
@ApiBearerAuth('access-token')
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly service: AuditService) {}

  @Get()
  @UseGuards(RolesGuard)
  @Roles(Role.TU, Role.BAUM_STAFF, Role.KABAG_UMUM, Role.KABIRO)
  @Header('Cache-Control', 'private, no-cache')
  @ApiOperation({
    summary:
      'Daftar riwayat perubahan status (audit log) dengan filter status, pelaku, tanggal, dan pagination (read-only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Daftar audit log terpaginasi ({ items, meta }).',
    schema: {
      example: {
        items: [
          {
            id: '550e8400-e29b-41d4-a716-446655440070',
            loanRequestId: '550e8400-e29b-41d4-a716-446655440010',
            fromStatus: 'DIPROSES_BAUM',
            toStatus: 'DISETUJUI',
            actorId: '550e8400-e29b-41d4-a716-446655440052',
            actorName: 'Kepala Bagian Umum UKRI',
            actorRole: 'KABAG_UMUM',
            reason: null,
            createdAt: '2026-12-19T10:00:00.000Z',
            pengajuan: {
              id: '550e8400-e29b-41d4-a716-446655440010',
              status: 'DISETUJUI',
              tanggalMulai: '2026-12-30',
              durasiHari: 2,
              unitKerja: 'HIMA SI',
            },
          },
        ],
        meta: {
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
        },
      },
    },
  })
  @ApiResponse(
    apiErrorExample(
      400,
      'Bad Request',
      'dateFrom tidak boleh lebih besar dari dateTo.',
      'Filter query atau rentang tanggal tidak valid.',
    ),
  )
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(
    apiErrorExample(
      403,
      'Forbidden',
      'Anda tidak memiliki akses untuk melakukan tindakan ini.',
      'Role tidak diizinkan atau akun TU tidak memiliki cakupan fakultas valid.',
    ),
  )
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query() query: ListAuditLogsQueryDto,
  ) {
    return this.service.findAll(user.sub, user.role, query);
  }
}
