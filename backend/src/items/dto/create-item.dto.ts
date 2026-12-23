import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';

export class CreateItemDto {
  @ApiProperty({ example: 'BRG-PRO-001' })
  @IsString()
  @IsNotEmpty()
  kode: string;

  @ApiProperty({ example: 'Proyektor Epson' })
  @IsString()
  @IsNotEmpty()
  nama: string;

  @ApiProperty({ example: 'Elektronik' })
  @IsString()
  @IsNotEmpty()
  kategori: string;

  @ApiProperty({ example: 8, minimum: 0 })
  @IsInt()
  @Min(0)
  totalStok: number;
}
