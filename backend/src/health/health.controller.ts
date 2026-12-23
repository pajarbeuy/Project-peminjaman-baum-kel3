import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  @Public()
  @Get()
  @ApiOperation({ summary: 'Cek status kesehatan layanan backend' })
  @ApiResponse({
    status: 200,
    description: 'Layanan berjalan normal.',
    schema: { example: { status: 'ok', service: 'baum-backend' } },
  })
  check() {
    return {
      status: 'ok',
      service: 'baum-backend',
    };
  }
}
