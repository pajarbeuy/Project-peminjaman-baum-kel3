import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateTuAccountDto {
  @ApiProperty({ example: 'tu.fiksi.baru@ukri.ac.id' })
  @IsEmail({}, { message: 'Format email tidak valid.' })
  @IsNotEmpty({ message: 'Email wajib diisi.' })
  email: string;

  @ApiProperty({
    example: 'TuUkri2026!',
    minLength: 8,
    description: 'Minimal 8 karakter, harus mengandung huruf dan angka.',
  })
  @IsString()
  @MinLength(8, { message: 'Password minimal 8 karakter.' })
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'Password harus mengandung minimal satu huruf dan satu angka.',
  })
  password: string;

  @ApiProperty({ example: 'Staf TU FIKSI 2' })
  @IsString()
  @IsNotEmpty({ message: 'Nama lengkap wajib diisi.' })
  @MaxLength(255, { message: 'Nama lengkap maksimal 255 karakter.' })
  namaLengkap: string;

  @ApiProperty({
    example: 'a1000000-0000-4000-8000-000000000001',
    description: 'UUID fakultas yang ditugaskan untuk akun TU ini.',
  })
  @IsUUID('4', { message: 'fakultasId harus berupa UUID yang valid.' })
  @IsNotEmpty({ message: 'fakultasId wajib diisi.' })
  fakultasId: string;
}
