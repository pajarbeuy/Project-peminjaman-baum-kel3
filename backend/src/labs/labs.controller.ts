import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { apiErrorExample } from '../common/swagger/api-error-responses';
import { Lab } from './entities/lab.entity';
import { LabsService } from './labs.service';

@ApiTags('Labs')
@Controller('labs')
export class LabsController {
  constructor(private readonly labsService: LabsService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Daftar laboratorium aktif beserta status ketersediaan',
  })
  @ApiQuery({
    name: 'date',
    required: false,
    example: '2026-12-30',
    description: 'Tanggal peminjaman (YYYY-MM-DD)',
  })
  @ApiResponse({
    status: 200,
    description: 'Daftar laboratorium.',
    type: [Lab],
    schema: {
      example: [
        {
          id: '550e8400-e29b-41d4-a716-446655440003',
          kode: 'LAB-KOM-02',
          nama: 'Lab Komputer 2',
          pengelola: 'Fakultas Fiksi',
          isActive: true,
          status: 'Tersedia',
        },
      ],
    },
  })
  findAll(
    @Query('date') date?: string,
  ): Promise<Array<Lab & { status: string }>> {
    return this.labsService.findAll(date);
  }

  @Public()
  @Get('availability')
  @ApiOperation({ summary: 'Ketersediaan laboratorium berdasarkan tanggal' })
  @ApiQuery({
    name: 'date',
    required: true,
    example: '2026-12-30',
    description: 'Tanggal peminjaman (YYYY-MM-DD)',
  })
  @ApiResponse({
    status: 200,
    description:
      'Daftar status ketersediaan laboratorium pada tanggal tersebut.',
    type: [Lab],
  })
  @ApiResponse(
    apiErrorExample(
      409,
      'Conflict',
      'Format tanggal harus YYYY-MM-DD.',
      'Format tanggal tidak sesuai YYYY-MM-DD.',
    ),
  )
  findAvailability(
    @Query('date') date: string,
  ): Promise<Array<Lab & { status: string }>> {
    return this.labsService.findAvailability(date);
  }
}
