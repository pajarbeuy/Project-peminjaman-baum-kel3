import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { LoanRequestStatus } from '../../common/enums/loan-request-status.enum';
import { Role } from '../../common/enums/role.enum';

export class ListAuditLogsQueryDto {
  @ApiPropertyOptional({
    enum: LoanRequestStatus,
    description: 'Filter berdasarkan status tujuan (toStatus).',
  })
  @IsOptional()
  @IsEnum(LoanRequestStatus)
  status?: LoanRequestStatus;

  @ApiPropertyOptional({
    description: 'Filter berdasarkan UUID pelaku perubahan status.',
  })
  @IsOptional()
  @IsUUID('4')
  actorId?: string;

  @ApiPropertyOptional({
    enum: Role,
    description: 'Filter berdasarkan role pelaku perubahan status.',
  })
  @IsOptional()
  @IsEnum(Role)
  actorRole?: Role;

  @ApiPropertyOptional({
    description: 'Filter berdasarkan UUID pengajuan peminjaman.',
  })
  @IsOptional()
  @IsUUID('4')
  loanRequestId?: string;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Tanggal awal filter (YYYY-MM-DD, inklusif).',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Format dateFrom harus YYYY-MM-DD.',
  })
  dateFrom?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Tanggal akhir filter (YYYY-MM-DD, inklusif).',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Format dateTo harus YYYY-MM-DD.',
  })
  dateTo?: string;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 20, default: 20, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
