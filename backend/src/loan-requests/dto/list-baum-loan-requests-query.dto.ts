import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { LoanRequestStatus } from '../../common/enums/loan-request-status.enum';

export const BAUM_VISIBLE_STATUSES = [
  LoanRequestStatus.DIVERIFIKASI_TU,
  LoanRequestStatus.DIPROSES_BAUM,
  LoanRequestStatus.DISETUJUI,
  LoanRequestStatus.DIKELUARKAN,
  LoanRequestStatus.SELESAI,
  LoanRequestStatus.DITOLAK,
] as const;

export class ListBaumLoanRequestsQueryDto {
  @ApiPropertyOptional({
    enum: BAUM_VISIBLE_STATUSES,
    description:
      'Filter status pengajuan yang sudah melewati tahap verifikasi TU.',
  })
  @IsOptional()
  @IsIn(BAUM_VISIBLE_STATUSES)
  status?: LoanRequestStatus;

  @ApiPropertyOptional({
    example: 1,
    minimum: 1,
    description: 'Nomor halaman opsional (>= 1).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({
    example: 20,
    minimum: 1,
    maximum: 100,
    description: 'Jumlah item per halaman opsional (1-100).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
