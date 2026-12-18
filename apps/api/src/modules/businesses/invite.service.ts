import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

/**
 * The centre invite programme: a centre hands its own code to its customers, and
 * a running count of the ones who actually book earns it free months.
 *
 * The rules that are settled, and the ones that are settings rather than code:
 *
 *  - the reward goes to the centre, never to the customer;
 *  - the count carries over: there is no period, no reset and no cap, so every
 *    full multiple of the threshold is one free month, whenever it arrives;
 *  - a month is time, not money: the subscription's end date moves forward by a
 *    calendar month, so nothing needs re-deriving when the price moves;
 *  - the programme ships off. Nothing counts and nothing is granted until
 *    INVITE_PROGRAMME_ENABLED is true.
 */
export const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const INVITE_CODE_LENGTH = 6;

const setting = (name: string, fallback: number): number => {
  const raw = Number(process.env[name] ?? fallback);
  return Number.isFinite(raw) && raw > 0 ? raw : fallback;
};

/** The threshold and the size of one award, as settings rather than arithmetic. */
export const inviteThreshold = () => setting('INVITE_REWARD_THRESHOLD', 30);
export const inviteMonthsPerAward = () => setting('INVITE_REWARD_MONTHS', 1);
export const inviteProgrammeEnabled = () => String(process.env.INVITE_PROGRAMME_ENABLED ?? 'false') === 'true';

/**
 * How many awards a count of `count` owes once `granted` have been given. Pure,
 * so the arithmetic that decides a free month can be read and tested on its own.
 */
export const awardsOwed = (count: number, granted: number, threshold: number): number => {
  if (threshold <= 0) return 0;
  const earned = Math.floor(count / threshold);
  return Math.max(0, earned - granted);
};

/** A code a person can read off a screen and type without confusing O and 0. */
export const makeInviteCode = (random: (max: number) => number): string => {
  let code = '';
  for (let i = 0; i < INVITE_CODE_LENGTH; i += 1) code += INVITE_ALPHABET[random(INVITE_ALPHABET.length)];
  return code;
};

@Injectable()
export class InviteService {
  private readonly logger = new Logger(InviteService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** A code that is not taken yet. Six characters from 32 leaves room to retry. */
  async freshCode(): Promise<string> {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const code = makeInviteCode((max) => Math.floor(Math.random() * max));
      const taken = await this.prisma.business.findUnique({ where: { inviteCode: code }, select: { id: true } });
      if (!taken) return code;
    }
    throw new Error('could not find a free invite code');
  }

  /** The centre behind a code a customer typed, or a refusal that says so. */
  async resolveCode(raw: string) {
    const code = raw.trim().toUpperCase();
    if (!code) throw new BadRequestException({ code: 'INVITE_CODE_UNKNOWN', message: 'That invite code belongs to no centre' });
    const business = await this.prisma.business.findUnique({
      where: { inviteCode: code },
      select: { id: true, nameAr: true, ownerUserId: true, isTest: true },
    });
    if (!business) {
      throw new BadRequestException({ code: 'INVITE_CODE_UNKNOWN', message: 'That invite code belongs to no centre' });
    }
    return business;
  }

  /**
   * Written once at signup and never moved. A customer belongs to the centre whose
   * code they used, and a second signup cannot take them away.
   */
  async attribute(userId: string, businessId: string, code: string) {
    await this.prisma.user.updateMany({
      where: { id: userId, invitedByBusinessId: null },
      data: { invitedByBusinessId: businessId, invitedByCode: code.trim().toUpperCase(), invitedAt: new Date() },
    });
  }

  /**
   * A customer counts for a centre when the booking they made there completed, the
   * customer's phone is verified, they were brought by that centre, and neither
   * side is a fixture. One customer counts once per centre, ever: the unique key
   * is the guard, so a second booking changes nothing.
   */
  async credit(booking: { id: string; businessId: string; customerUserId: string | null }) {
    if (!inviteProgrammeEnabled() || !booking.customerUserId) return false;
    const [business, customer] = await Promise.all([
      this.prisma.business.findUnique({ where: { id: booking.businessId }, select: { isTest: true } }),
      this.prisma.user.findUnique({
        where: { id: booking.customerUserId },
        select: { isTest: true, phoneVerifiedAt: true, invitedByBusinessId: true },
      }),
    ]);
    if (!business || !customer) return false;
    if (business.isTest || customer.isTest) return false;
    if (customer.invitedByBusinessId !== booking.businessId) return false;
    if (!customer.phoneVerifiedAt) return false;
    try {
      await this.prisma.businessInviteCredit.create({
        data: { businessId: booking.businessId, customerUserId: booking.customerUserId, bookingId: booking.id },
      });
      return true;
    } catch {
      // The unique key is the answer to "already counted": not an error.
      return false;
    }
  }

  /**
   * The count can go down. A booking that turned out to be a no-show, or was
   * cancelled after the fact, stops counting: the row is revoked rather than
   * deleted, so the record says what happened.
   */
  async revokeForBooking(bookingId: string, reason: string) {
    const { count } = await this.prisma.businessInviteCredit.updateMany({
      where: { bookingId, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: reason.slice(0, 40) },
    });
    if (count > 0) this.logger.warn(`revoked ${count} invite credit(s) for booking ${bookingId}: ${reason}`);
    return count;
  }

  /** What the centre's screen shows: the code, the count and what it is worth. */
  async progress(businessId: string) {
    const threshold = inviteThreshold();
    const [business, counted, rewards] = await Promise.all([
      this.prisma.business.findUnique({ where: { id: businessId }, select: { inviteCode: true } }),
      this.prisma.businessInviteCredit.count({ where: { businessId, revokedAt: null } }),
      this.prisma.businessReward.findMany({ where: { businessId }, orderBy: { ordinal: 'asc' } }),
    ]);
    if (!business) throw new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'Unknown business' });
    return {
      code: business.inviteCode,
      counted,
      threshold,
      monthsPerAward: inviteMonthsPerAward(),
      awardsGranted: rewards.length,
      monthsGranted: rewards.reduce((sum, reward) => sum + reward.months, 0),
      toNextAward: threshold - (counted % threshold),
      programmeEnabled: inviteProgrammeEnabled(),
    };
  }

  /**
   * Grant every month the count has earned and not yet been given. Idempotent by
   * construction: the ordinal is the unique key, so two customers crossing the
   * threshold in the same run grant one month, and a second crossing grants the
   * next one rather than being swallowed.
   */
  async runAwards(now: Date = new Date()) {
    if (!inviteProgrammeEnabled()) return { granted: 0, businesses: 0, enabled: false };
    const threshold = inviteThreshold();
    const months = inviteMonthsPerAward();
    const businesses = await this.prisma.businessInviteCredit.groupBy({
      by: ['businessId'],
      where: { revokedAt: null },
      _count: { _all: true },
    });
    let granted = 0;
    let touched = 0;
    for (const row of businesses) {
      const count = row._count._all;
      const already = await this.prisma.businessReward.count({ where: { businessId: row.businessId } });
      const owed = awardsOwed(count, already, threshold);
      if (owed === 0) continue;
      for (let i = 0; i < owed; i += 1) {
        const ordinal = already + i + 1;
        const applied = await this.applyOneMonth(row.businessId, ordinal, threshold, months, count, now);
        if (applied) granted += 1;
      }
      touched += 1;
    }
    return { granted, businesses: touched, enabled: true };
  }

  private async applyOneMonth(businessId: string, ordinal: number, threshold: number, months: number, counted: number, now: Date) {
    return this.prisma.$transaction(async (tx) => {
      const subscription = await tx.businessSubscription.findFirst({
        where: { businessId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, status: true, endsAt: true, trialEndsAt: true },
      });
      const field = subscription?.status === 'trialing' || !subscription?.endsAt ? 'trialEndsAt' : 'endsAt';
      const before = subscription ? (field === 'trialEndsAt' ? subscription.trialEndsAt : subscription.endsAt) : null;
      const base = before && before > now ? before : now;
      const after = new Date(base);
      after.setMonth(after.getMonth() + months);

      try {
        await tx.businessReward.create({
          data: {
            businessId,
            ordinal,
            threshold,
            months,
            counted,
            grantedAt: now,
            subscriptionId: subscription?.id ?? null,
            endsBefore: before,
            endsAfter: after,
          },
        });
      } catch {
        // The ordinal already exists: this month was granted by an earlier run.
        return false;
      }
      if (subscription) {
        await tx.businessSubscription.update({
          where: { id: subscription.id },
          data: field === 'trialEndsAt' ? { trialEndsAt: after } : { endsAt: after },
        });
      }
      return true;
    });
  }

  /**
   * After a revocation, an award whose threshold the count no longer reaches is
   * not taken back: the centre was told it earned it. It is marked instead, so it
   * is visible as something to look at rather than quietly keeping a free month.
   */
  async flagQuestionableAwards(businessId: string) {
    const counted = await this.prisma.businessInviteCredit.count({ where: { businessId, revokedAt: null } });
    const rewards = await this.prisma.businessReward.findMany({
      where: { businessId, questionableAt: null },
      orderBy: { ordinal: 'asc' },
    });
    let flagged = 0;
    for (const reward of rewards) {
      if (counted >= reward.threshold * reward.ordinal) continue;
      await this.prisma.businessReward.update({
        where: { id: reward.id },
        data: { questionableAt: new Date(), questionableWhy: `count fell to ${counted}` },
      });
      flagged += 1;
    }
    return flagged;
  }
}
