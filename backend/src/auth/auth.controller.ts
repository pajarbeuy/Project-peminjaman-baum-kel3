import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { AuthResponseDto } from './dto/auth-response.dto';
import { apiErrorExample } from '../common/swagger/api-error-responses';
import { Public } from './decorators/public.decorator';
import { JwtRefreshGuard } from './guards/jwt-refresh.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import type { JwtPayload } from './interfaces/jwt-payload.interface';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * Registrasi Mahasiswa baru.
   * Role otomatis MAHASISWA; TU/BAUM didaftarkan via seed.
   */
  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Registrasi akun Mahasiswa baru' })
  @ApiResponse({
    status: 201,
    description: 'Registrasi berhasil.',
    type: AuthResponseDto,
  })
  @ApiResponse(
    apiErrorExample(
      400,
      'Bad Request',
      ['email must be an email', 'password must be longer than or equal to 8 characters'],
      'Validasi input gagal.',
    ),
  )
  @ApiResponse(
    apiErrorExample(
      409,
      'Conflict',
      'Registrasi tidak dapat diproses. Periksa kembali data yang Anda masukkan.',
      'Registrasi tidak dapat diproses (email duplikat atau fakultas/prodi tidak cocok).',
    ),
  )
  register(@Body() dto: RegisterDto): Promise<AuthResponseDto> {
    return this.authService.register(dto);
  }

  /**
   * Login untuk semua role.
   * Mengembalikan access token (10 menit) + refresh token (7 hari).
   */
  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login semua role (Mahasiswa, TU, BAUM, dll.)' })
  @ApiResponse({
    status: 200,
    description: 'Login berhasil.',
    type: AuthResponseDto,
  })
  @ApiResponse(
    apiErrorExample(
      400,
      'Bad Request',
      ['email must be an email'],
      'Format input login tidak valid.',
    ),
  )
  @ApiResponse(
    apiErrorExample(
      401,
      'Unauthorized',
      'Email atau password yang Anda masukkan salah.',
      'Email atau password salah.',
    ),
  )
  login(@Body() dto: LoginDto): Promise<AuthResponseDto> {
    return this.authService.login(dto);
  }

  /**
   * Perbarui access token menggunakan refresh token.
   * Menerapkan refresh token rotation: token lama diinvalidasi, pasangan baru diterbitkan.
   */
  @Public()
  @UseGuards(JwtRefreshGuard)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('refresh-token')
  @ApiOperation({
    summary: 'Perbarui access token menggunakan refresh token',
  })
  @ApiResponse({
    status: 200,
    description: 'Token berhasil diperbarui.',
    type: AuthResponseDto,
  })
  @ApiResponse(
    apiErrorExample(
      401,
      'Unauthorized',
      'Sesi tidak valid. Silakan login kembali.',
      'Refresh token tidak valid atau sudah kedaluwarsa.',
    ),
  )
  refresh(
    @CurrentUser() user: JwtPayload & { refreshToken: string },
  ): Promise<AuthResponseDto> {
    return this.authService.refreshTokens(user.sub, user.refreshToken);
  }

  /**
   * Logout: invalidasi refresh token di server.
   * Setelah logout, refresh token lama tidak dapat digunakan.
   */
  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Logout dan invalidasi refresh token' })
  @ApiResponse({
    status: 200,
    description: 'Berhasil keluar.',
    schema: { example: { message: 'Berhasil keluar.' } },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  logout(
    @CurrentUser() user: JwtPayload,
  ): Promise<{ message: string }> {
    return this.authService.logout(user.sub);
  }
}
