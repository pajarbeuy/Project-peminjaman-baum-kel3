import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class LoanRequestItemDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440001' })
  @IsUUID('4')
  itemId: string;

  @ApiProperty({ example: 2, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  jumlah: number;
}

export class CreateLoanRequestDto {
  @ApiProperty({ example: '2026-12-30' })
  @IsDateString()
  tanggalMulai: string;

  @ApiProperty({ example: 2, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  durasiHari: number;

  @ApiProperty({ example: 'Seminar Nasional Teknologi Informasi' })
  @IsString()
  @IsNotEmpty()
  keperluan: string;

  @ApiProperty({ example: 'HIMA Sistem Informasi' })
  @IsString()
  @IsNotEmpty()
  unitKerja: string;

  @ApiProperty({ example: 'Budi Santoso' })
  @IsString()
  @IsNotEmpty()
  penanggungJawab: string;

  @ApiProperty({ example: '081234567890' })
  @IsString()
  @IsNotEmpty()
  kontakPeminjam: string;

  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440002',
    description: 'Pilih tepat satu: roomId atau labId.',
  })
  @ValidateIf((o) => !o.labId)
  @IsUUID('4')
  roomId?: string;

  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440003',
    description: 'Pilih tepat satu: roomId atau labId.',
  })
  @ValidateIf((o) => !o.roomId)
  @IsUUID('4')
  labId?: string;

  @ApiProperty({ type: [LoanRequestItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LoanRequestItemDto)
  items: LoanRequestItemDto[];
}
