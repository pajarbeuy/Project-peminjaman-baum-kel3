import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';

export class ListTuQueryDto {
  @ApiPropertyOptional({
    example: 'a1000000-0000-4000-8000-000000000001',
    description: 'Filter berdasarkan UUID fakultas.',
  })
  @IsOptional()
  @IsUUID('4', { message: 'fakultasId harus berupa UUID yang valid.' })
  fakultasId?: string;

  @ApiPropertyOptional({
    example: true,
    description: 'Filter berdasarkan status aktif (true/false).',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value as unknown;
  })
  @IsBoolean({ message: 'isActive harus berupa boolean.' })
  isActive?: boolean;
}
