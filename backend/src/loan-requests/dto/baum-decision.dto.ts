import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export enum BaumDecision {
  SETUJU = 'SETUJU',
  TOLAK = 'TOLAK',
}

export class BaumDecisionDto {
  @ApiProperty({
    enum: BaumDecision,
    example: BaumDecision.SETUJU,
    description: 'Keputusan akhir peminjaman oleh Kabag Umum (BR-04).',
  })
  @IsEnum(BaumDecision)
  keputusan: BaumDecision;

  @ApiPropertyOptional({
    example: 'Jadwal ruang berbenturan dengan kegiatan akademik.',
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
