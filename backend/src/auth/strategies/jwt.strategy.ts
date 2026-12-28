import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import type { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '../../users/users.service';
import { JwtPayload } from '../interfaces/jwt-payload.interface';
import { isSessionIdleExpired } from '../utils/session-idle.util';

const ACTIVITY_TOUCH_INTERVAL_MS = 15_000;

/**
 * Strategi untuk memvalidasi ACCESS TOKEN serta menegakkan
 * sliding idle session timeout 10 menit berbasis lastActivityAt.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
      passReqToCallback: true,
    });
  }

  /**
   * Memastikan sesi masih aktif (belum logout dan tidak idle > 10 menit).
   * Bila ada aktivitas user (non-background-poll), lastActivityAt diperbarui.
   */
  async validate(req: Request, payload: JwtPayload): Promise<JwtPayload> {
    const user = await this.usersService.findByIdWithRefreshToken(payload.sub);

    if (!user || !user.isActive || !user.hashedRefreshToken) {
      throw new UnauthorizedException(
        'Sesi tidak valid atau telah keluar. Silakan login kembali.',
      );
    }

    const now = new Date();
    if (isSessionIdleExpired(user.lastActivityAt, now)) {
      await this.usersService.updateRefreshToken(user.id, null);
      throw new UnauthorizedException(
        'Sesi berakhir karena tidak ada aktivitas selama 10 menit. Silakan login kembali.',
      );
    }

    const isBackgroundPoll = req.headers['x-background-poll'] === 'true';
    const lastMs = user.lastActivityAt
      ? new Date(user.lastActivityAt).getTime()
      : 0;
    if (!isBackgroundPoll && now.getTime() - lastMs >= ACTIVITY_TOUCH_INTERVAL_MS) {
      await this.usersService.touchLastActivity(user.id, now);
    }

    return payload;
  }
}
