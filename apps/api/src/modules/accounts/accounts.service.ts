import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthService, type TokenPair } from '../auth/auth.service';
import { OtpService, normalisePhone } from '../auth/otp.service';

/**
 * Phase 2 account flows: signup with a phone and a login code, profile edits,
 * and moving an account to a new phone number with verification of the new one.
 */
@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  async requestSignupCode(rawPhone: string) {
    const phone = normalisePhone(rawPhone);
    const existing = await this.prisma.user.findUnique({ where: { phone } });
    if (existing && !existing.deletedAt) {
      throw new ConflictException({ code: 'PHONE_TAKEN', message: 'This phone number already has an account' });
    }
    return this.otp.requestFor(phone, 'signup', { allowUnknownUser: true });
  }

  async verifySignup(input: { phone: string; code: string; fullName: string; email?: string }): Promise<TokenPair> {
    const phone = normalisePhone(input.phone);
    const existing = await this.prisma.user.findUnique({ where: { phone } });
    if (existing && !existing.deletedAt) {
      throw new ConflictException({ code: 'PHONE_TAKEN', message: 'This phone number already has an account' });
    }
    await this.otp.consume(phone, 'signup', input.code);

    const user = await this.prisma.$transaction(async (tx) => {
      const created = existing
        ? await tx.user.update({
            where: { id: existing.id },
            data: { deletedAt: null, fullName: input.fullName, email: input.email ?? null, phoneVerifiedAt: new Date() },
          })
        : await tx.user.create({
            data: {
              phone,
              fullName: input.fullName,
              email: input.email ?? null,
              phoneVerifiedAt: new Date(),
            },
          });
      const customerRole = await tx.role.findUnique({ where: { code: 'customer' } });
      if (customerRole) {
        const already = await tx.userRole.findFirst({
          where: { userId: created.id, roleId: customerRole.id, businessId: null, branchId: null },
        });
        if (!already) {
          await tx.userRole.create({ data: { userId: created.id, roleId: customerRole.id, grantedBy: created.id } });
        }
      }
      await this.audit.log(tx, {
        actorUserId: created.id,
        action: 'account.signup',
        entityType: 'user',
        entityId: created.id,
        after: { phone: created.phone, fullName: created.fullName },
      });
      return created;
    });

    return this.auth.issue(user.id);
  }

  async updateProfile(userId: string, dto: { fullName?: string; email?: string }) {
    const before = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.user.update({
        where: { id: userId },
        data: { fullName: dto.fullName ?? undefined, email: dto.email ?? undefined },
        select: { id: true, phone: true, email: true, fullName: true },
      });
      await this.audit.log(tx, {
        actorUserId: userId,
        action: 'account.profile.update',
        entityType: 'user',
        entityId: userId,
        before: { fullName: before.fullName, email: before.email },
        after: { fullName: after.fullName, email: after.email },
      });
      return after;
    });
  }

  async requestPhoneChange(userId: string, rawPhone: string) {
    const phone = normalisePhone(rawPhone);
    const current = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (current.phone === phone) {
      throw new BadRequestException({ code: 'PHONE_UNCHANGED', message: 'This is already the account phone' });
    }
    const taken = await this.prisma.user.findUnique({ where: { phone } });
    if (taken) {
      throw new ConflictException({ code: 'PHONE_TAKEN', message: 'This phone number already has an account' });
    }
    return this.otp.requestFor(phone, 'phone_change', { allowUnknownUser: true });
  }

  async verifyPhoneChange(userId: string, rawPhone: string, code: string) {
    const phone = normalisePhone(rawPhone);
    const taken = await this.prisma.user.findUnique({ where: { phone } });
    if (taken && taken.id !== userId) {
      throw new ConflictException({ code: 'PHONE_TAKEN', message: 'This phone number already has an account' });
    }
    await this.otp.consume(phone, 'phone_change', code);

    const before = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.user.update({
        where: { id: userId },
        data: { phone, phoneVerifiedAt: new Date() },
        select: { id: true, phone: true, phoneVerifiedAt: true },
      });
      // Every existing session belongs to the old number: force a fresh login.
      await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log(tx, {
        actorUserId: userId,
        action: 'account.phone.change',
        entityType: 'user',
        entityId: userId,
        before: { phone: before.phone },
        after: { phone: after.phone },
      });
      return after;
    });
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, phone: true, email: true, fullName: true, status: true, locale: true, createdAt: true, avatarUpdatedAt: true },
    });
    if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Unknown user' });
    const { avatarUpdatedAt, ...rest } = user;
    return { ...rest, avatarUrl: avatarUpdatedAt ? `/api/users/${user.id}/avatar` : null };
  }
}
