import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class UpdateTuStatusDto {
  @ApiProperty({
    example: false,
    description: 'Status aktif akun TU (true = aktif, false = nonaktif).',
  })
  @IsBoolean({ message: 'isActive harus berupa boolean.' })
  isActive: boolean;
}
