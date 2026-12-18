import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthService, type TokenPair } from '../auth/auth.service';
import { OtpService, assertPhoneShape, normalisePhone } from '../auth/otp.service';
import { InviteService } from '../businesses/invite.service';

/**
 * Phase 2 account flows: signup with a phone and a login code, profile edits,
 * and moving an account to a new phone number with verification of the new one.
 */
/**
 * Why someone closed their account. A fixed set, because a free sentence cannot
 * be counted, and the app shows its own Arabic for each code. Optional in both
 * directions: a person leaving is never asked twice and never blocked.
 */
export const ACCOUNT_DELETE_REASONS = [
  'not_using',
  'too_expensive',
  'missing_feature',
  'found_alternative',
  'nothing_nearby',
  'privacy',
  'other',
] as const;

export type AccountDeleteReason = (typeof ACCOUNT_DELETE_REASONS)[number];

@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invite: InviteService,
    private readonly otp: OtpService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Signup starts with an e-mail address: the code goes there now, while the
   * phone stays the identity the account signs in with.
   */
  async requestSignupCode(rawPhone: string, input: { email: string; accountType?: 'customer' | 'business' }) {
    const phone = assertPhoneShape(normalisePhone(rawPhone));
    const existing = await this.prisma.user.findUnique({ where: { phone } });
    // A guest row from a QR booking is not an account: it has no way to log in,
    // and this signup is the phone claiming it. One phone, one customer.
    if (existing && !existing.deletedAt && !existing.isGuest) {
      throw new ConflictException({ code: 'PHONE_TAKEN', message: 'This phone number already has an account' });
    }
    const email = input.email.trim().toLowerCase();
    const emailTaken = await this.prisma.user.findFirst({ where: { email, deletedAt: null } });
    if (emailTaken) {
      throw new ConflictException({ code: 'EMAIL_TAKEN', message: 'This e-mail already has an account' });
    }
    return this.otp.requestFor(phone, 'signup', {
      allowUnknownUser: true,
      email,
      accountType: input.accountType ?? 'customer',
    });
  }

  async verifySignup(input: {
    phone: string;
    code: string;
    firstName: string;
    lastName: string;
    gender?: 'male' | 'female' | 'unspecified';
    dateOfBirth?: string;
    inviteCode?: string;
    centreInviteCode?: string;
  }): Promise<TokenPair> {
    const phone = assertPhoneShape(normalisePhone(input.phone));
    const existing = await this.prisma.user.findUnique({ where: { phone } });
    if (existing && !existing.deletedAt && !existing.isGuest) {
      throw new ConflictException({ code: 'PHONE_TAKEN', message: 'This phone number already has an account' });
    }
    // The address the code was sent to is the one the account keeps: it was proven.
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { phone, purpose: 'signup', consumedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { email: true, accountType: true },
    });
    const email = challenge?.email ?? null;
    const accountType = challenge?.accountType ?? 'customer';
    // The centre's code, resolved before the code is spent and before anything is
    // written: an unknown code refuses the signup rather than being dropped, and it
    // does not cost the person the code they just received.
    const centreCode = input.centreInviteCode?.trim();
    const centre = centreCode ? await this.invite.resolveCode(centreCode) : null;
    if (centre && accountType !== 'customer') {
      throw new BadRequestException({
        code: 'INVITE_CODE_NOT_FOR_BUSINESS',
        message: 'A centre code belongs to a customer signup, not to a centre',
      });
    }
    await this.otp.consume(phone, 'signup', input.code);
    const fullName = `${input.firstName.trim()} ${input.lastName.trim()}`.trim();

    const user = await this.prisma.$transaction(async (tx) => {
      const created = existing
        ? await tx.user.update({
            where: { id: existing.id },
            data: {
              deletedAt: null,
              fullName,
              firstName: input.firstName,
              lastName: input.lastName,
              gender: input.gender ?? 'unspecified',
              dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
              inviteCode: input.inviteCode ?? null,
              email,
              accountType,
              phoneVerifiedAt: new Date(),
              // The phone just proved itself, so this row stops being a guest and
              // becomes the one account that phone will ever have.
              isGuest: false,
            },
          })
        : await tx.user.create({
            data: {
              phone,
              fullName,
              firstName: input.firstName,
              lastName: input.lastName,
              gender: input.gender ?? 'unspecified',
              dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
              inviteCode: input.inviteCode ?? null,
              email,
              accountType,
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

    // Written once, after the row exists: the centre this customer came through.
    // A customer who used a centre's code is that centre's for good.
    if (centre) await this.invite.attribute(user.id, centre.id, centreCode!);

    return this.auth.issue(user.id);
  }

  /**
   * A person closing their own account. The phone must be typed back exactly,
   * and an account that still owns a business is refused: the business goes
   * first, so a shop is never left with no owner.
   */
  async deleteAccount(userId: string, dto: { confirmPhone: string; reason?: AccountDeleteReason; reasonNote?: string }) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, phone: true, fullName: true, deletedAt: true },
    });
    if (!user || user.deletedAt) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Unknown account' });
    if (normalisePhone((dto.confirmPhone ?? '').trim()) !== user.phone) {
      throw new BadRequestException({
        code: 'CONFIRMATION_REQUIRED',
        message: 'Send your phone number exactly as it is on the account to confirm',
      });
    }
    const owned = await this.prisma.business.count({ where: { ownerUserId: userId } });
    if (owned > 0) {
      throw new ConflictException({
        code: 'OWNS_BUSINESS',
        message: 'Delete the business first: an account that still runs a centre cannot be removed',
      });
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.queueEntry.deleteMany({ where: { customerUserId: userId } });
      await tx.booking.deleteMany({ where: { customerUserId: userId } });
      await tx.favorite.deleteMany({ where: { userId } });
      await tx.deviceToken.deleteMany({ where: { userId } });
      await tx.refreshToken.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.complaint.deleteMany({ where: { userId } });
      await tx.userRole.deleteMany({ where: { userId } });
      // An employee row outlives the account: the shop keeps its staff list.
      await tx.employee.updateMany({ where: { userId }, data: { userId: null } });
      await tx.user.delete({ where: { id: userId } });
      // The reason lives here because a reason nobody stores is worse than not
      // asking. It is optional: an account still closes when both fields are
      // absent, and nothing about leaving is ever blocked by a question.
      await this.audit.log(tx, {
        actorUserId: null,
        action: 'account.delete',
        entityType: 'user',
        entityId: userId,
        before: { phone: user.phone },
        after: { reason: dto.reason ?? null, reasonNote: dto.reasonNote?.trim() || null },
      });
      return { deleted: true, id: userId };
    });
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
    const phone = assertPhoneShape(normalisePhone(rawPhone));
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
    const phone = assertPhoneShape(normalisePhone(rawPhone));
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
      select: {
        id: true,
        phone: true,
        email: true,
        fullName: true,
        firstName: true,
        lastName: true,
        gender: true,
        dateOfBirth: true,
        accountType: true,
        inviteCode: true,
        status: true,
        locale: true,
        createdAt: true,
        avatarUpdatedAt: true,
      },
    });
    if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Unknown user' });
    const { avatarUpdatedAt, ...rest } = user;
    // The delete rule has to be knowable before the button is pressed, so the
    // profile carries it rather than leaving the app to discover a refusal.
    const ownedBusinesses = await this.prisma.business.count({ where: { ownerUserId: userId } });
    return {
      ...rest,
      avatarUrl: avatarUpdatedAt ? `/api/users/${user.id}/avatar` : null,
      accountDeletion: {
        allowed: ownedBusinesses === 0,
        reason: ownedBusinesses === 0 ? null : 'OWNS_BUSINESS',
      },
    };
  }
}
