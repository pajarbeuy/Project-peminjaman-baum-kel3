import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { Room } from './entities/room.entity';
import { RoomsService } from './rooms.service';
import { apiErrorExample } from '../common/swagger/api-error-responses';

@ApiTags('Rooms')
@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Daftar ruang aktif beserta status ketersediaan' })
  @ApiQuery({
    name: 'date',
    required: false,
    example: '2026-12-30',
    description: 'Tanggal peminjaman (YYYY-MM-DD)',
  })
  @ApiResponse({
    status: 200,
    description: 'Daftar ruang.',
    type: [Room],
    schema: {
      example: [
        {
          id: '550e8400-e29b-41d4-a716-446655440002',
          kode: '6.1',
          lantai: 6,
          nomor: 1,
          isActive: true,
          status: 'Tersedia',
        },
      ],
    },
  })
  findAll(
    @Query('date') date?: string,
  ): Promise<Array<Room & { status: string }>> {
    return this.roomsService.findAll(date);
  }

  @Public()
  @Get('availability')
  @ApiOperation({ summary: 'Ketersediaan ruang berdasarkan tanggal' })
  @ApiQuery({
    name: 'date',
    required: true,
    example: '2026-12-30',
    description: 'Tanggal peminjaman (YYYY-MM-DD)',
  })
  @ApiResponse({
    status: 200,
    description: 'Daftar status ketersediaan ruang pada tanggal tersebut.',
    type: [Room],
  })
  @ApiResponse(
    apiErrorExample(
      400,
      'Bad Request',
      'Format tanggal harus YYYY-MM-DD.',
      'Parameter tanggal tidak valid.',
    ),
  )
  availability(
    @Query('date') date: string,
  ): Promise<Array<Room & { status: string }>> {
    return this.roomsService.findAvailability(date);
  }
}
