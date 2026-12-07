import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { AuditService } from '../audit/audit.module';
import { PrismaService } from '../prisma/prisma.module';
import { RedisService } from '../redis/redis.module';

const MAX_FAILED_LOGINS = 5;
const LOCK_DURATION_MINUTES = 15;
const REFRESH_TOKEN_TTL_DAYS = 7;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private getAccessSecret(): string {
    return this.configService.get<string>('JWT_ACCESS_SECRET') ?? 'dev-access-secret-change-me';
  }

  private getRefreshSecret(): string {
    return this.configService.get<string>('JWT_REFRESH_SECRET') ?? 'dev-refresh-secret-change-me';
  }

  async login(
    email: string,
    password: string,
    deviceInfo?: string,
    ipAddress?: string,
  ) {
    const user = await this.prisma.user.findFirst({
      where: { email: email.toLowerCase(), deletedAt: null },
    });

    if (!user) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException({
        code: 'ACCOUNT_DISABLED',
        message: 'Your account is not active. Contact your administrator.',
      });
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new ForbiddenException({
        code: 'ACCOUNT_LOCKED',
        message: `Account temporarily locked due to failed attempts. Try again after ${user.lockedUntil.toISOString()}`,
      });
    }

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      const nextCount = user.failedLoginCount + 1;
      const lockedUntil =
        nextCount >= MAX_FAILED_LOGINS
          ? new Date(Date.now() + LOCK_DURATION_MINUTES * 60 * 1000)
          : null;

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: nextCount >= MAX_FAILED_LOGINS ? 0 : nextCount,
          lockedUntil,
        },
      });

      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    // Admin 2FA OTP challenge when enabled
    if (user.role === 'ADMIN' && user.twoFactorEnabled) {
      const otpCode = String(crypto.randomInt(100000, 999999));
      const otpToken = crypto.randomBytes(24).toString('hex');
      await this.redis.setJson(
        `otp:${otpToken}`,
        { userId: user.id, code: otpCode },
        300,
      );
      this.logger.log(`Admin 2FA OTP issued for ${user.email}: ${otpCode}`);
      return {
        requiresOtp: true,
        otpToken,
        accessToken: '',
      };
    }

    const tokens = await this.issueTokenPair(user.id, user.companyId, user.role, user.email, deviceInfo);

    await this.audit.log({
      companyId: user.companyId,
      userId: user.id,
      action: 'USER_LOGIN',
      entityType: 'USER',
      entityId: user.id,
      ipAddress,
    });

    return {
      ...tokens,
      user: this.sanitizeUser(user),
    };
  }

  async verifyOtp(otpToken: string, code: string, deviceInfo?: string, ipAddress?: string) {
    const cached = await this.redis.getJson<{ userId: string; code: string }>(`otp:${otpToken}`);
    if (!cached || cached.code !== code) {
      throw new UnauthorizedException({
        code: 'INVALID_OTP',
        message: 'Invalid or expired verification code',
      });
    }

    const user = await this.prisma.user.findFirst({
      where: { id: cached.userId, deletedAt: null, status: 'ACTIVE' },
    });
    if (!user) {
      throw new UnauthorizedException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }

    await this.redis.delByPrefix(`otp:${otpToken}`);

    const tokens = await this.issueTokenPair(user.id, user.companyId, user.role, user.email, deviceInfo);
    await this.audit.log({
      companyId: user.companyId,
      userId: user.id,
      action: 'ADMIN_OTP_VERIFIED',
      entityType: 'USER',
      entityId: user.id,
      ipAddress,
    });

    return {
      ...tokens,
      user: this.sanitizeUser(user),
    };
  }

  async issueTokenPair(
    userId: string,
    companyId: string,
    role: string,
    email: string,
    deviceInfo?: string,
  ) {
    const accessToken = await this.jwtService.signAsync(
      { sub: userId, companyId, role, email, type: 'access' },
      { secret: this.getAccessSecret(), expiresIn: '15m' },
    );

    const rawRefresh = crypto.randomBytes(48).toString('hex');
    const refreshJwt = await this.jwtService.signAsync(
      { sub: userId, jti: rawRefresh, type: 'refresh' },
      { secret: this.getRefreshSecret(), expiresIn: `${REFRESH_TOKEN_TTL_DAYS}d` },
    );

    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.hashToken(refreshJwt),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 86400 * 1000),
        deviceInfo,
      },
    });

    return { accessToken, refreshToken: refreshJwt };
  }

  async refresh(refreshToken: string, deviceInfo?: string) {
    if (!refreshToken) {
      throw new UnauthorizedException({
        code: 'MISSING_REFRESH_TOKEN',
        message: 'Refresh token is required',
      });
    }

    try {
      await this.jwtService.verifyAsync(refreshToken, { secret: this.getRefreshSecret() });
    } catch {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token is invalid or expired',
      });
    }

    const tokenHash = this.hashToken(refreshToken);
    const existing = await this.prisma.refreshToken.findFirst({
      where: {
        tokenHash,
        revokedAt: null,
        deletedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: { user: true },
    });

    if (!existing || existing.user.status !== 'ACTIVE' || existing.user.deletedAt) {
      throw new UnauthorizedException({
        code: 'REVOKED_REFRESH_TOKEN',
        message: 'Refresh token has been revoked or expired',
      });
    }

    // Rotate refresh token
    await this.prisma.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });

    const tokens = await this.issueTokenPair(
      existing.user.id,
      existing.user.companyId,
      existing.user.role,
      existing.user.email,
      deviceInfo ?? existing.deviceInfo ?? undefined,
    );

    return {
      ...tokens,
      user: this.sanitizeUser(existing.user),
    };
  }

  async logout(refreshToken?: string) {
    if (refreshToken) {
      const tokenHash = this.hashToken(refreshToken);
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { loggedOut: true };
  }

  async logoutAll(userId: string) {
    const result = await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { revokedCount: result.count };
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findFirst({
      where: { email: email.toLowerCase(), deletedAt: null },
    });
    if (user) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          resetTokenHash: this.hashToken(rawToken),
          resetTokenExpires: new Date(Date.now() + 60 * 60 * 1000),
        },
      });
      this.logger.log(`Password reset token generated for ${user.email}: ${rawToken}`);
    }
    return { sent: true };
  }

  async resetPassword(token: string, newPassword: string) {
    const tokenHash = this.hashToken(token);
    const user = await this.prisma.user.findFirst({
      where: {
        resetTokenHash: tokenHash,
        resetTokenExpires: { gt: new Date() },
        deletedAt: null,
      },
    });
    if (!user) {
      throw new BadRequestException({
        code: 'INVALID_RESET_TOKEN',
        message: 'Reset token is invalid or expired',
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        resetTokenHash: null,
        resetTokenExpires: null,
      },
    });
    await this.logoutAll(user.id);

    return { reset: true };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
    });
    if (!user) {
      throw new UnauthorizedException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }

    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) {
      throw new BadRequestException({
        code: 'WRONG_PASSWORD',
        message: 'Current password is incorrect',
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    return { changed: true };
  }

  sanitizeUser(user: {
    id: string;
    companyId: string;
    role: string;
    parentId: string | null;
    name: string;
    email: string;
    phone: string | null;
    whatsappOptIn: boolean;
    emailOptIn: boolean;
    avatarUrl: string | null;
    department: string | null;
    designation: string | null;
    status: string;
    twoFactorEnabled: boolean;
    lastLoginAt: Date | null;
    createdAt: Date;
  }) {
    return {
      id: user.id,
      companyId: user.companyId,
      role: user.role,
      parentId: user.parentId,
      name: user.name,
      email: user.email,
      phone: user.phone,
      whatsappOptIn: user.whatsappOptIn,
      emailOptIn: user.emailOptIn,
      avatarUrl: user.avatarUrl,
      department: user.department,
      designation: user.designation,
      status: user.status,
      twoFactorEnabled: user.twoFactorEnabled,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
    };
  }
}
