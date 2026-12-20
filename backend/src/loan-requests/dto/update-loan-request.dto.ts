import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { LoanRequestItemDto } from './create-loan-request.dto';

export class UpdateLoanRequestDto {
  @ApiPropertyOptional({ example: '2026-12-30' })
  @IsOptional()
  @IsDateString()
  tanggalMulai?: string;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  durasiHari?: number;

  @ApiPropertyOptional({ example: 'Seminar Teknologi Informasi' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  keperluan?: string;

  @ApiPropertyOptional({ example: 'HIMA SI' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  unitKerja?: string;

  @ApiPropertyOptional({ example: 'Budi Santoso' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  penanggungJawab?: string;

  @ApiPropertyOptional({ example: '081234567890' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  kontakPeminjam?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @IsUUID('4')
  roomId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @IsUUID('4')
  labId?: string | null;

  @ApiPropertyOptional({ type: [LoanRequestItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => LoanRequestItemDto)
  items?: LoanRequestItemDto[];
}
