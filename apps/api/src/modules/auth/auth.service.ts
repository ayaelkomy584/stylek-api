import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { currentRequest } from '../../common/http/request-context';

export type TokenPair = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: 'Bearer';
};

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  private get accessTtl(): number {
    return Number(this.config.get('ACCESS_TOKEN_TTL') ?? 900);
  }

  private get refreshDays(): number {
    return Number(this.config.get('REFRESH_TOKEN_TTL_DAYS') ?? 30);
  }

  async issue(userId: string, meta?: { userAgent?: string; ip?: string; method?: string }): Promise<TokenPair> {
    const accessToken = await this.jwt.signAsync({ sub: userId }, { expiresIn: this.accessTtl });
    const refreshToken = randomBytes(48).toString('base64url');
    const familyId = randomUUID();
    const expiresAt = new Date(Date.now() + this.refreshDays * 24 * 60 * 60 * 1000);
    const ctx = currentRequest();
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: sha256(refreshToken),
        familyId,
        expiresAt,
        // The request context reads the forwarded header and is the only source
        // that names the caller; req.ip behind two proxies names their private hop.
        userAgent: (ctx?.userAgent ?? meta?.userAgent)?.slice(0, 255) ?? null,
        ip: ctx?.ip ?? meta?.ip ?? null,
      },
    });
    // Every new session leaves a record: who, how, from where, when.
    await this.audit.log(this.prisma, {
      actorUserId: userId,
      action: 'auth.login',
      entityType: 'user',
      entityId: userId,
      after: { method: meta?.method ?? 'unknown' },
    });
    return { accessToken, refreshToken, expiresIn: this.accessTtl, tokenType: 'Bearer' };
  }

  async rotate(refreshToken: string, meta?: { userAgent?: string; ip?: string }): Promise<TokenPair> {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(refreshToken) } });
    if (!row) {
      throw new UnauthorizedException({ code: 'AUTH_INVALID_REFRESH', message: 'Refresh token not recognised' });
    }
    if (row.revokedAt) {
      // Reuse of a rotated token means the token leaked: kill the whole family.
      await this.prisma.refreshToken.updateMany({
        where: { familyId: row.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.log(this.prisma, {
        actorUserId: row.userId,
        action: 'auth.session_revoked',
        entityType: 'user',
        entityId: row.userId,
        after: { reason: 'reuse' },
      });
      throw new UnauthorizedException({ code: 'AUTH_REFRESH_REUSED', message: 'Refresh token already used' });
    }
    if (row.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException({ code: 'AUTH_REFRESH_EXPIRED', message: 'Refresh token expired' });
    }

    const accessToken = await this.jwt.signAsync({ sub: row.userId }, { expiresIn: this.accessTtl });
    const nextToken = randomBytes(48).toString('base64url');
    const expiresAt = new Date(Date.now() + this.refreshDays * 24 * 60 * 60 * 1000);

    await this.prisma.$transaction([
      this.prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } }),
      this.prisma.refreshToken.create({
        data: {
          userId: row.userId,
          tokenHash: sha256(nextToken),
          familyId: row.familyId,
          expiresAt,
          userAgent: (currentRequest()?.userAgent ?? meta?.userAgent)?.slice(0, 255) ?? null,
          ip: currentRequest()?.ip ?? meta?.ip ?? null,
        },
      }),
    ]);

    return { accessToken, refreshToken: nextToken, expiresIn: this.accessTtl, tokenType: 'Bearer' };
  }

  async logout(refreshToken: string): Promise<{ revoked: boolean }> {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(refreshToken) } });
    if (!row) return { revoked: false };
    await this.prisma.refreshToken.updateMany({
      where: { familyId: row.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.log(this.prisma, {
      actorUserId: row.userId,
      action: 'auth.session_revoked',
      entityType: 'user',
      entityId: row.userId,
      after: { reason: 'logout' },
    });
    return { revoked: true };
  }
}
