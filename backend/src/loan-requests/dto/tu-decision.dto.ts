import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export enum TuDecision {
  SETUJU = 'SETUJU',
  TOLAK = 'TOLAK',
}

export class TuDecisionDto {
  @ApiProperty({
    enum: TuDecision,
    example: TuDecision.SETUJU,
    description: 'Keputusan verifikasi tahap pertama oleh TU.',
  })
  @IsEnum(TuDecision)
  keputusan: TuDecision;

  @ApiPropertyOptional({
    example: 'Dokumen KTM belum terbaca jelas.',
    description:
      'Wajib diisi saat keputusan adalah TOLAK (maksimal 1000 karakter).',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  alasan?: string;
}
