import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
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
}
