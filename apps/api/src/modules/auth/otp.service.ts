import { BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { OtpPurpose } from '@prisma/client';
import { randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DeliveryService } from '../notifications/delivery/delivery.service';
import { AuthService, type TokenPair } from './auth.service';
import { AuditService } from '../audit/audit.service';

export const OTP_LENGTH = 6;
export const OTP_TTL_SECONDS = 600;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_WINDOW_MINUTES = 15;
// Configurable so a demo deployment can raise it without touching the rule in code.
export const OTP_MAX_REQUESTS_PER_WINDOW = Number(process.env.OTP_MAX_REQUESTS_PER_WINDOW ?? 3);

const hashCode = (code: string, salt?: string): string => {
  const useSalt = salt ?? randomBytes(16).toString('hex');
  const derived = scryptSync(code, useSalt, 32).toString('hex');
  return `scrypt$${useSalt}$${derived}`;
};

const verifyHash = (code: string, stored: string): boolean => {
  const [scheme, salt, digest] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !digest) return false;
  const candidate = scryptSync(code, salt, 32);
  const expected = Buffer.from(digest, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
};

export const normalisePhone = (phone: string): string => {
  const cleaned = phone.replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('00')) return `+${cleaned.slice(2)}`;
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.startsWith('0')) return `+20${cleaned.slice(1)}`;
  return `+${cleaned}`;
};

/**
 * The shape an account phone must have: Egypt, then the ten-digit mobile number
 * that starts with 1. Egypt only, because that is who this product serves, and a
 * number that does not fit it is a number nobody can be reached on.
 *
 * This exists because a short number used to be accepted silently: the app sends
 * the digits exactly as typed, so nine of them became a real account that the
 * person could never sign into again with the number they know. A shape rule here
 * fails that at the door instead of leaving a row nobody can find.
 */
export const EGYPT_MOBILE = /^\+201\d{9}$/;

export const assertPhoneShape = (phone: string): string => {
  if (!EGYPT_MOBILE.test(phone)) {
    throw new BadRequestException({
      code: 'PHONE_INVALID',
      // The owner's line, handed over verbatim: the app shows this exact sentence,
      // so a person never gets two different ones for one mistake depending on
      // which half of the product caught it.
      message: 'الرقم مش مظبوط. اكتبه زي 01012345678.',
    });
  }
  return phone;
};

@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly delivery: DeliveryService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  /** A refused sign-in is worth as much as a successful one when something goes wrong. */
  private async noteRefusal(phone: string, reason: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { phone }, select: { id: true } });
    await this.audit.log(this.prisma, {
      actorUserId: user?.id ?? null,
      action: 'auth.login_failed',
      entityType: 'user',
      entityId: user?.id ?? null,
      after: { method: 'otp', reason, phone },
    });
  }

  /** Issues one code for a phone and a purpose, and hands it to the free delivery channel. */
  async requestFor(
    phone: string,
    purpose: OtpPurpose,
    options: { allowUnknownUser?: boolean; email?: string; accountType?: 'customer' | 'business' } = {},
  ) {
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (!options.allowUnknownUser && (!user || user.deletedAt)) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'No account uses this phone number' });
    }

    const since = new Date(Date.now() - OTP_WINDOW_MINUTES * 60 * 1000);
    const recent = await this.prisma.otpChallenge.count({
      where: { phone, purpose, createdAt: { gte: since } },
    });
    if (recent >= OTP_MAX_REQUESTS_PER_WINDOW) {
      throw new HttpException(
        {
          code: 'OTP_RATE_LIMITED',
          message: `Too many codes requested. Try again in ${OTP_WINDOW_MINUTES} minutes.`,
          details: { windowMinutes: OTP_WINDOW_MINUTES, max: OTP_MAX_REQUESTS_PER_WINDOW },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // The sending account is shared with another project and allows 300 a day in
    // total, so STYLEK keeps its own ceiling. It counts codes that were actually
    // SENT in the last 24 hours, not requests: a send that failed, or a request
    // refused before sending, must not spend the allowance. The ceiling is set
    // for real traffic (ten centres signing up in one morning), and abuse is
    // held down per phone instead of service-wide.
    const target = options.email ?? user?.email ?? null;
    const since24 = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const dailyCap = Number(process.env.OTP_EMAIL_DAILY_CAP ?? 400);
    const phoneDailyCap = Number(process.env.OTP_PHONE_DAILY_CAP ?? 10);
    if (phoneDailyCap > 0) {
      const sentToPhoneToday = await this.prisma.otpChallenge.count({
        where: { phone, deliveredAt: { gte: since24 } },
      });
      if (sentToPhoneToday >= phoneDailyCap) {
        throw new HttpException(
          {
            code: 'OTP_RATE_LIMITED',
            message: 'Too many codes requested for this number. Try again tomorrow.',
            details: { cap: phoneDailyCap, windowHours: 24 },
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    if (target && dailyCap > 0) {
      const sentToday = await this.prisma.otpChallenge.count({
        where: { deliveredAt: { gte: since24 } },
      });
      if (sentToday >= dailyCap) {
        throw new HttpException(
          {
            code: 'OTP_EMAIL_BUDGET',
            message: 'The daily budget for this service is used up. Try again tomorrow.',
            details: { cap: dailyCap },
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const code = String(randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, '0');
    const challenge = await this.prisma.otpChallenge.create({
      data: {
        phone,
        email: options.email ?? user?.email ?? null,
        accountType: options.accountType ?? 'customer',
        codeHash: hashCode(code),
        purpose,
        expiresAt: new Date(Date.now() + OTP_TTL_SECONDS * 1000),
      },
    });

    // Codes go to e-mail now. The phone stays the login identity, but it is no
    // longer where the code is delivered.
    const result = await this.delivery.send({
      to: target ?? phone,
      subject: 'رمز التحقق من ستايلك',
      body: `رمز التحقق الخاص بك هو ${code}. صالح لمدة ${OTP_TTL_SECONDS / 60} دقائق.`,
      code,
    });

    // Record the send, and only a real one: this is what the daily budget counts.
    if (result.delivered) {
      await this.prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { deliveredAt: new Date() },
      });
    }

    return {
      challengeId: challenge.id,
      purpose,
      channel: result.channel,
      delivered: result.delivered,
      expiresInSeconds: OTP_TTL_SECONDS,
      // Only the development console channel returns the code, so the app can show it on screen.
      devCode: result.preview,
    };
  }

  /** Validates a code once, counts wrong attempts, and marks the challenge used. */
  async consume(phone: string, purpose: OtpPurpose, code: string): Promise<void> {
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { phone, purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge) {
      await this.noteRefusal(phone, 'no_code');
      throw new HttpException({ code: 'OTP_NOT_FOUND', message: 'Request a new code' }, HttpStatus.BAD_REQUEST);
    }
    if (challenge.expiresAt.getTime() <= Date.now()) {
      await this.noteRefusal(phone, 'expired');
      throw new HttpException({ code: 'OTP_EXPIRED', message: 'This code has expired' }, HttpStatus.BAD_REQUEST);
    }
    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      throw new HttpException(
        { code: 'OTP_TOO_MANY_ATTEMPTS', message: 'Too many wrong attempts, request a new code' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (!verifyHash(code, challenge.codeHash)) {
      await this.prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      await this.noteRefusal(phone, 'wrong_code');
      throw new HttpException({ code: 'OTP_INVALID', message: 'Wrong code' }, HttpStatus.BAD_REQUEST);
    }
    await this.prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
  }

  async request(rawPhone: string) {
    const phone = assertPhoneShape(normalisePhone(rawPhone));
    return this.requestFor(phone, OtpPurpose.login);
  }

  async verify(rawPhone: string, code: string): Promise<TokenPair> {
    const phone = assertPhoneShape(normalisePhone(rawPhone));
    await this.consume(phone, OtpPurpose.login, code);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { phone } });
    await this.prisma.user.update({ where: { id: user.id }, data: { phoneVerifiedAt: new Date() } });
    return this.auth.issue(user.id, { method: 'otp' });
  }
}
