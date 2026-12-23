import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { Program } from './entities/program.entity';
import { ProgramsService } from './programs.service';

@ApiTags('Programs')
@Controller('faculties/:fakultasId/programs')
export class ProgramsController {
  constructor(private readonly programsService: ProgramsService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Daftar program studi berdasarkan fakultas' })
  @ApiParam({
    name: 'fakultasId',
    description: 'UUID fakultas',
    example: 'a1000000-0000-4000-8000-000000000001',
  })
  @ApiResponse({
    status: 200,
    description: 'Daftar program studi.',
    type: [Program],
    schema: {
      example: [
        {
          id: '550e8400-e29b-41d4-a716-446655440020',
          nama: 'Sistem Informasi',
          fakultasId: 'a1000000-0000-4000-8000-000000000001',
        },
      ],
    },
  })
  findByFaculty(@Param('fakultasId') fakultasId: string): Promise<Program[]> {
    return this.programsService.findByFacultyId(fakultasId);
  }
}
