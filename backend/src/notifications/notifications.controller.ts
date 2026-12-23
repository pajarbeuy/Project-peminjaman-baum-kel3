import {
  Controller,
  Get,
  Header,
  Param,
  Patch,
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
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { Role } from '../common/enums/role.enum';
import { ListNotificationsQueryDto } from './dto/list-notifications-query.dto';
import { NotificationsService } from './notifications.service';
import { apiErrorExample } from '../common/swagger/api-error-responses';

@ApiTags('Notifications')
@ApiBearerAuth('access-token')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-cache')
  @ApiOperation({
    summary:
      'Daftar notifikasi dalam aplikasi milik pengguna yang sedang login (semua role)',
  })
  @ApiQuery({ name: 'unread', required: false, enum: ['true', 'false'] })
  @ApiQuery({ name: 'acknowledged', required: false, enum: ['true', 'false'] })
  @ApiResponse({
    status: 200,
    description: 'Daftar notifikasi milik pengguna.',
    schema: {
      example: [
        {
          id: '550e8400-e29b-41d4-a716-446655440050',
          recipientId: '550e8400-e29b-41d4-a716-446655440020',
          loanRequestId: '550e8400-e29b-41d4-a716-446655440010',
          type: 'PERUBAHAN_STATUS',
          decisionStatus: 'DIVERIFIKASI_TU',
          title: 'Status pengajuan: Diverifikasi TU (Diteruskan ke BAUM)',
          message:
            'Pengajuan unit HIMA SI (2026-12-30, 2 hari) kini berstatus Diverifikasi TU (Diteruskan ke BAUM).',
          actorId: '550e8400-e29b-41d4-a716-446655440052',
          actorName: 'Staf TU Fakultas Fiksi',
          actorRole: 'TU',
          isRead: false,
          readAt: null,
          isAcknowledged: false,
          acknowledgedAt: null,
          acknowledgedBy: null,
          createdAt: '2026-12-19T10:00:00.000Z',
          pengajuan: {
            id: '550e8400-e29b-41d4-a716-446655440010',
            tanggalMulai: '2026-12-30',
            durasiHari: 2,
            keperluan: 'Seminar Nasional',
            unitKerja: 'HIMA SI',
            status: 'DIVERIFIKASI_TU',
            rejectionReason: null,
          },
        },
      ],
    },
  })
  @ApiResponse(
    apiErrorExample(
      400,
      'Bad Request',
      ['unread must be one of the following values: true, false'],
      'Query parameter tidak valid.',
    ),
  )
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query() query: ListNotificationsQueryDto,
  ) {
    return this.service.findForUser(user.sub, {
      unread: query.unread === undefined ? undefined : query.unread === 'true',
      acknowledged:
        query.acknowledged === undefined
          ? undefined
          : query.acknowledged === 'true',
    });
  }

  @Get('unread-count')
  @Header('Cache-Control', 'private, no-cache')
  @ApiOperation({
    summary:
      'Jumlah notifikasi belum dibaca milik pengguna (polling ringan untuk ikon/badge notifikasi)',
  })
  @ApiResponse({
    status: 200,
    description: 'Jumlah notifikasi belum dibaca beserta checkedAt.',
    schema: {
      example: {
        unreadCount: 3,
        checkedAt: '2026-12-19T11:30:00.000Z',
      },
    },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  unreadCount(@CurrentUser() user: JwtPayload) {
    return this.service.countUnreadForUser(user.sub);
  }

  @Patch('read-all')
  @ApiOperation({
    summary: 'Menandai seluruh notifikasi milik pengguna sebagai sudah dibaca',
  })
  @ApiResponse({
    status: 200,
    description: 'Seluruh notifikasi belum dibaca ditandai sebagai dibaca.',
    schema: { example: { updatedCount: 3 } },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  markAllAsRead(@CurrentUser() user: JwtPayload) {
    return this.service.markAllAsRead(user.sub);
  }

  @Patch(':id/read')
  @ApiOperation({
    summary: 'Menandai satu notifikasi sebagai sudah dibaca (idempotent)',
  })
  @ApiParam({ name: 'id', description: 'UUID notifikasi' })
  @ApiResponse({
    status: 200,
    description: 'Notifikasi ditandai sebagai sudah dibaca.',
    schema: {
      example: {
        id: '550e8400-e29b-41d4-a716-446655440050',
        isRead: true,
        readAt: '2026-12-19T11:35:00.000Z',
      },
    },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(
    apiErrorExample(
      403,
      'Forbidden',
      'Anda tidak memiliki akses untuk menandai notifikasi milik pengguna lain.',
      'Notifikasi milik pengguna lain.',
    ),
  )
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Notifikasi tidak ditemukan.', 'Notifikasi tidak ditemukan.'))
  markAsRead(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.markAsRead(id, user.sub);
  }

  @Patch(':id/acknowledge')
  @UseGuards(RolesGuard)
  @Roles(Role.KABIRO)
  @ApiOperation({
    summary: 'Menandai notifikasi keputusan akhir sebagai diketahui oleh Kabiro',
  })
  @ApiParam({ name: 'id', description: 'UUID notifikasi' })
  @ApiResponse({
    status: 200,
    description: 'Notifikasi ditandai sebagai diketahui (idempotent).',
    schema: {
      example: {
        id: '550e8400-e29b-41d4-a716-446655440050',
        isRead: true,
        isAcknowledged: true,
        acknowledgedAt: '2026-12-19T11:35:00.000Z',
        acknowledgedBy: '550e8400-e29b-41d4-a716-446655440051',
      },
    },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(
    apiErrorExample(
      403,
      'Forbidden',
      'Anda tidak memiliki akses untuk menandai notifikasi milik pengguna lain.',
      'Bukan role KABIRO atau notifikasi milik pengguna lain.',
    ),
  )
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Notifikasi tidak ditemukan.', 'Notifikasi tidak ditemukan.'))
  acknowledge(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.acknowledge(id, user.sub, user.role);
  }
}
