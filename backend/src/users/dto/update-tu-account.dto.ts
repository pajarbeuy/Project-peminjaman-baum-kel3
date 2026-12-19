import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateTuAccountDto {
  @ApiPropertyOptional({ example: 'Staf TU FTI Koordinator' })
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Nama lengkap tidak boleh kosong.' })
  @MaxLength(255, { message: 'Nama lengkap maksimal 255 karakter.' })
  namaLengkap?: string;

  @ApiPropertyOptional({
    example: 'a1000000-0000-4000-8000-000000000002',
    description: 'UUID fakultas baru untuk menetapkan/memindahkan TU.',
  })
  @IsOptional()
  @IsUUID('4', { message: 'fakultasId harus berupa UUID yang valid.' })
  fakultasId?: string;

  @ApiPropertyOptional({
    example: 'TuUkriBaru2026!',
    minLength: 8,
    description: 'Password baru (opsional, minimal 8 karakter huruf & angka).',
  })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'Password minimal 8 karakter.' })
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'Password harus mengandung minimal satu huruf dan satu angka.',
  })
  password?: string;

  @ApiPropertyOptional({
    example: true,
    description: 'Status aktif akun TU.',
  })
  @IsOptional()
  @IsBoolean({ message: 'isActive harus berupa boolean.' })
  isActive?: boolean;
}
