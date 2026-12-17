import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { AuditService } from '../audit/audit.service';
import type { Access } from '../../common/types/access.types';
import { isSubscriptionRunning, subscriptionState, type SubscriptionState } from '../../common/subscription-gate';
import { DeliveryService } from '../notifications/delivery/delivery.service';
import { PushService } from '../notifications/push/push.service';

export const LAUNCH_BRANCH_CAP = 100;
export const ADDITIONAL_BRANCH_DISCOUNT_PERCENT = 50;

/**
 * The four reminder messages, in the product owner's words. Deliberately empty:
 * a reminder without his wording is not sent at all, so nothing reaches a real
 * inbox in a language he did not choose. Fill a kind and the next scan sends it.
 */
export const REMINDER_TEXT: Record<string, { subject: string; body: string } | undefined> = {
  d7: {
    subject: 'فاضل 7 أيام في اشتراك ستايلك.',
    body: 'فاضل 7 أيام في اشتراك ستايلك. جدد عشان المركز يفضل ظاهر للعملاء ويستقبل حجوزات.',
  },
  d3: {
    subject: 'فاضل 3 أيام في اشتراك ستايلك.',
    body: 'فاضل 3 أيام في اشتراك ستايلك. جدد قبل ما الحجز يقف.',
  },
  d1: {
    subject: 'بكرة آخر يوم في اشتراك ستايلك.',
    body: 'بكرة آخر يوم في اشتراك ستايلك. جدد عشان المركز يفضل شغال.',
  },
  d0: {
    subject: 'اشتراكك في ستايلك خلص.',
    body: 'اشتراكك في ستايلك خلص. المركز مش هيظهر في البحث ومش هيستقبل حجوزات جديدة لحد ما تجدد. حجوزاتك القديمة زي ما هي.',
  },
};

/** The one call to action, used by the mail button and the in-app banner alike. */
export const REMINDER_ACTION_LABEL = 'جدد الاشتراك';

/** One price rule for the public quote and the business activation that locks it. */
function payableBusinessPlanPrice(
  plan: { priceEgp: Prisma.Decimal; launchPriceEgp: Prisma.Decimal | null; launchEndsAt: Date | null },
  now: Date,
) {
  const launch = plan.launchPriceEgp;
  if (launch !== null && (plan.launchEndsAt === null || plan.launchEndsAt.getTime() > now.getTime())) {
    return { amount: launch, launchWindowOpen: true };
  }
  return { amount: plan.priceEgp, launchWindowOpen: false };
}

@Injectable()
export class SubscriptionsService {
  /**
   * The four moments a reminder is owed, counted back from the end of the
   * period. The words come from the product owner and live in REMINDER_TEXT;
   * until a kind has text, the scan leaves it unsent rather than mailing a
   * placeholder in the wrong language.
   */
  private static readonly REMINDER_KINDS = [
    { kind: 'd7', days: 7 },
    { kind: 'd3', days: 3 },
    { kind: 'd1', days: 1 },
    { kind: 'd0', days: 0 },
  ] as const;

  private readonly logger = new Logger(SubscriptionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly delivery: DeliveryService,
    private readonly push: PushService,
  ) {}

  /**
   * The three plans a business can buy. Each row carries the price, the monthly
   * equivalent (price divided by the months it covers) and which one is best
   * value per month, so the app never has to do that arithmetic itself.
   */
  async plans() {
    const rows = await this.prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { durationMonths: 'asc' },
    });
    const now = new Date();
    const shaped = rows.map((plan) => {
      const price = Number(plan.priceEgp);
      const months = plan.durationMonths;
      const launch = plan.launchPriceEgp == null ? null : Number(plan.launchPriceEgp);
      const { amount, launchWindowOpen } = payableBusinessPlanPrice(plan, now);
      const payable = Number(amount);
      return {
        code: plan.code,
        nameAr: plan.nameAr,
        durationMonths: months,
        priceEgp: price,
        monthlyEquivalentEgp: Number((price / months).toFixed(2)),
        isLaunchOffer: plan.isLaunchOffer,
        launchPriceEgp: launch,
        launchEndsAt: plan.launchEndsAt,
        launchWindowOpen,
        /// True while the discount has no end date: it would run forever.
        launchEndsAtMissing: launch != null && plan.launchEndsAt == null,
        payablePriceEgp: payable,
        payableMonthlyEquivalentEgp: Number((payable / months).toFixed(2)),
      };
    });
    const cheapest = shaped.reduce(
      (best, row) => (best == null || row.payableMonthlyEquivalentEgp < best.payableMonthlyEquivalentEgp ? row : best),
      null as null | (typeof shaped)[number],
    );
    return shaped.map((row) => ({ ...row, isBestValue: cheapest ? row.code === cheapest.code : false }));
  }

  /** One subscription per business. Status is computed so an expired one never reads as active. */
  async forBusiness(access: Access, businessId: string) {
    const business = await this.prisma.business.findUnique({ where: { id: businessId }, select: { id: true } });
    if (!business) throw new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'Unknown business' });
    this.access.assertBusiness(access, businessId);
    const row = await this.prisma.businessSubscription.findFirst({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });
    if (!row) {
      return {
        businessId,
        // The one word the app reads. No row at all means nothing is running.
        state: 'expired' as SubscriptionState,
        status: 'none' as const,
        isActive: false,
        canReactivate: true,
        plan: null,
        trialEndsAt: null,
        endsAt: null,
        daysLeft: null,
        plans: await this.plans(),
      };
    }
    const now = new Date();
    const ends = row.status === 'trialing' ? row.trialEndsAt : row.endsAt;
    const expired = ends != null && ends.getTime() <= now.getTime();
    const status = expired ? 'expired' : row.status;
    const running = isSubscriptionRunning({ status: row.status, trialEndsAt: row.trialEndsAt, endsAt: row.endsAt }, now);
    const state = subscriptionState({ status: row.status, trialEndsAt: row.trialEndsAt, endsAt: row.endsAt }, now);
    // Owed reminders are written the moment the subscription is looked at, so the
    // scan always has something to find and the banner has something to show.
    await this.ensureReminders(row.id, businessId, row.status, row.trialEndsAt, row.endsAt);
    const reminders = await this.prisma.subscriptionReminder.findMany({
      where: { subscriptionId: row.id },
      orderBy: { dueAt: 'asc' },
      select: { kind: true, dueAt: true, sentAt: true },
    });
    return {
      businessId,
      state,
      status,
      // The owner's own screen: false means the public listing is off and new
      // bookings are refused until they pay.
      isActive: running,
      canReactivate: !running,
      plans: running ? [] : await this.plans(),
      plan: {
        code: row.plan.code,
        nameAr: row.plan.nameAr,
        durationMonths: row.plan.durationMonths,
        // What the centre pays today. The list price rides beside it, and the
        // locked amount is what an activation actually recorded.
        payableEgp: Number(payableBusinessPlanPrice(row.plan, now).amount),
        launchPriceEgp: row.plan.launchPriceEgp == null ? null : Number(row.plan.launchPriceEgp),
        priceEgp: Number(row.plan.priceEgp),
        priceLockedEgp: row.priceLockedEgp == null ? null : Number(row.priceLockedEgp),
        monthlyEquivalentEgp: Number(
          (Number(payableBusinessPlanPrice(row.plan, now).amount) / row.plan.durationMonths).toFixed(2),
        ),
      },
      trialEndsAt: row.trialEndsAt,
      startedAt: row.startedAt,
      endsAt: row.endsAt,
      daysLeft: ends == null ? null : Math.max(0, Math.ceil((ends.getTime() - now.getTime()) / 86_400_000)),
      paymentRoute: row.paymentRoute,
      paymentReference: row.paymentReference,
      activatedAt: row.activatedAt,
      reminders,
      // The banner the app shows: the first moment that has arrived and not passed.
      // Its words come from the same map the email uses, so the two can never differ.
      nextReminder: (() => {
        const reached = reminders.filter((r) => r.dueAt.getTime() <= now.getTime());
        const row = reached.length ? reached[reached.length - 1] : reminders.find((r) => r.dueAt.getTime() > now.getTime()) ?? null;
        if (!row) return null;
        const text = REMINDER_TEXT[row.kind];
        return {
          kind: row.kind,
          dueAt: row.dueAt,
          sentAt: row.sentAt,
          // Null until the moment has actually arrived: a banner is not a countdown.
          text: row.dueAt.getTime() <= now.getTime() ? text?.body ?? null : null,
          actionLabel: REMINDER_ACTION_LABEL,
        };
      })(),
    };
  }

  /** One row per owed reminder; upserting keeps the due date right after a plan change. */
  async ensureReminders(subscriptionId: string, businessId: string, status: string, trialEndsAt: Date | null, endsAt: Date | null) {
    const end = status === 'trialing' ? trialEndsAt : endsAt;
    if (!end) return;
    for (const reminder of SubscriptionsService.REMINDER_KINDS) {
      const dueAt = new Date(end.getTime() - reminder.days * 86_400_000);
      await this.prisma.subscriptionReminder.upsert({
        where: { subscriptionId_kind: { subscriptionId, kind: reminder.kind } },
        update: { dueAt },
        create: { businessId, subscriptionId, kind: reminder.kind, dueAt },
      });
    }
  }

  /** What the scan would send right now: owed, not sent, and the business still reachable. */
  async dueReminders(now: Date = new Date()) {
    return this.prisma.subscriptionReminder.findMany({
      where: { sentAt: null, dueAt: { lte: now } },
      orderBy: { dueAt: 'asc' },
      take: 200,
      include: {
        business: { select: { id: true, nameAr: true, owner: { select: { id: true, email: true, fullName: true } } } },
      },
    });
  }

  /**
   * How long a claim may stay 'sending' before it is treated as abandoned.
   * A send is one mail round trip, seconds at most; the scan runs hourly. Fifteen
   * minutes is far above any send still in flight and far below the next scan, so
   * a row released here is retried by the very next scan rather than a day later.
   */
  static readonly STALE_CLAIM_MINUTES = 15;

  /**
   * A crash between claiming a row and sending it leaves the claim set and the
   * row never due again, which loses that reminder silently. Give it back.
   */
  private async releaseStaleClaims(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - SubscriptionsService.STALE_CLAIM_MINUTES * 60_000);
    const { count } = await this.prisma.subscriptionReminder.updateMany({
      where: { channel: 'sending', sentAt: { lt: cutoff } },
      data: { sentAt: null, channel: null },
    });
    if (count > 0) {
      this.logger.warn(`released ${count} reminder claim(s) stuck in 'sending' for over ${SubscriptionsService.STALE_CLAIM_MINUTES} minutes`);
    }
    return count;
  }

  /**
   * Send every reminder that is due. Idempotent: a row is marked sent only after
   * a channel accepted it, so a failed send is retried on the next run.
   */
  async runReminders(now: Date = new Date()) {
    const reaped = await this.releaseStaleClaims(now);
    const due = await this.dueReminders(now);
    const result = { due: due.length, sent: 0, skippedNoText: 0, skippedNoEmail: 0, skippedStale: 0, failed: 0, reaped };

    // A missed day must not turn into two notices at once, and a seven-day
    // warning that arrives after the period ended is worse than no warning. Per
    // business only the most recent due reminder is worth sending; the older
    // ones are closed without a mail.
    const latestByBusiness = new Map<string, string>();
    for (const reminder of due) {
      const current = latestByBusiness.get(reminder.businessId);
      if (!current || reminder.dueAt.getTime() > (due.find((r) => r.id === current)?.dueAt.getTime() ?? 0)) {
        latestByBusiness.set(reminder.businessId, reminder.id);
      }
    }

    for (const reminder of due) {
      const isLatest = latestByBusiness.get(reminder.businessId) === reminder.id;
      if (!isLatest) {
        await this.prisma.subscriptionReminder.updateMany({
          where: { id: reminder.id, sentAt: null },
          data: { sentAt: now, channel: 'skipped' },
        });
        result.skippedStale += 1;
        continue;
      }
      // The in-app row is written whatever happens to the e-mail: the bell is a
      // separate surface and must not depend on a mail channel being healthy.
      const owner = reminder.business?.owner;
      if (owner?.id) {
        const subscription = await this.prisma.businessSubscription.findUnique({
          where: { id: reminder.subscriptionId },
          select: { trialEndsAt: true, endsAt: true, status: true },
        });
        const endsAt = subscription?.status === 'trialing' ? subscription.trialEndsAt : subscription?.endsAt ?? null;
        await this.push
          .subscriptionReminder(owner.id, {
            businessId: reminder.businessId,
            businessName: reminder.business?.nameAr ?? '',
            kind: reminder.kind,
            endsAt,
            daysLeft: endsAt ? Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / 86_400_000)) : null,
          })
          .catch(() => undefined);
      }

      const text = REMINDER_TEXT[reminder.kind];
      if (!text) {
        result.skippedNoText += 1;
        continue;
      }
      const email = reminder.business?.owner?.email;
      if (!email) {
        result.skippedNoEmail += 1;
        continue;
      }

      // Claim the row before anything leaves the building. Three callers can now
      // fire this scan in the same minute (the repository workflow, the cron
      // service and the agent's own wake), and all three see the same row as due.
      // Only the one whose conditional update matches gets to send, so the owner
      // never receives the same reminder twice.
      const claim = await this.prisma.subscriptionReminder.updateMany({
        where: { id: reminder.id, sentAt: null },
        data: { sentAt: now, channel: 'sending' },
      });
      if (claim.count === 0) {
        result.skippedStale += 1;
        continue;
      }

      const sent = await this.delivery.send({ to: email, subject: text.subject, body: text.body });
      if (sent.delivered) {
        await this.prisma.subscriptionReminder.update({ where: { id: reminder.id }, data: { channel: sent.channel } });
        result.sent += 1;
      } else {
        // Release the claim: a failed send must be retried by the next run, not
        // swallowed because one attempt marked it.
        await this.prisma.subscriptionReminder.update({
          where: { id: reminder.id },
          data: { sentAt: null, channel: null },
        });
        result.failed += 1;
      }
    }
    return result;
  }

  /**
   * Platform staff mark a business paid after a bank or wallet transfer. The
   * reference is saved once; nothing here moves money.
   */
  async activateBusiness(
    actorId: string,
    access: Access,
    businessId: string,
    dto: { planCode: string; paymentRoute: 'bank_transfer' | 'wallet' | 'cash' | 'other'; paymentReference: string; note?: string },
  ) {
    this.access.assertPlatform(access);
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { code: dto.planCode } });
    if (!plan || !plan.isActive) throw new NotFoundException({ code: 'PLAN_NOT_FOUND', message: 'Unknown or inactive plan' });
    const business = await this.prisma.business.findUnique({ where: { id: businessId }, select: { id: true } });
    if (!business) throw new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'Unknown business' });

    const reference = dto.paymentReference.trim();
    if (reference.length < 3) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'A payment reference is required' });
    }
    const row = await this.prisma.$transaction(async (tx) => {
      // Activations are operator actions, so serialize them across businesses.
      // The check, expiry calculation, write and audit history share the lock.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(92871, 1)`;
      const [used] = await tx.$queryRaw<{ used: boolean }[]>`
        SELECT EXISTS (
          SELECT 1 FROM business_subscriptions WHERE btrim(payment_reference) = ${reference}
          UNION ALL
          SELECT 1 FROM audit_logs
          WHERE action = 'business.subscription.activate'
            AND btrim("after" ->> 'paymentReference') = ${reference}
        ) AS used
      `;
      if (used.used) {
        throw new ConflictException({
          code: 'PAYMENT_REFERENCE_ALREADY_USED',
          message: 'This payment reference has already been used to activate a subscription',
        });
      }
      const now = new Date();
      const { amount: priceLockedEgp } = payableBusinessPlanPrice(plan, now);
      const current = await tx.businessSubscription.findFirst({ where: { businessId }, orderBy: { createdAt: 'desc' } });
      // An early payment extends from the later of today and the paid-through date.
      const alreadyPaidTo = current?.status === 'active' && current.endsAt && current.endsAt.getTime() > now.getTime() ? current.endsAt : now;
      const endsAt = new Date(alreadyPaidTo);
      endsAt.setMonth(endsAt.getMonth() + plan.durationMonths);
      const saved = current
        ? await tx.businessSubscription.update({
            where: { id: current.id },
            data: {
              planId: plan.id,
              status: 'active',
              startedAt: now,
              endsAt,
              priceLockedEgp,
              activatedAt: now,
              activatedBy: actorId,
              paymentRoute: dto.paymentRoute,
              paymentReference: reference,
              note: dto.note ?? null,
            },
          })
        : await tx.businessSubscription.create({
            data: {
              businessId,
              planId: plan.id,
              status: 'active',
              startedAt: now,
              endsAt,
              priceLockedEgp,
              activatedAt: now,
              activatedBy: actorId,
              paymentRoute: dto.paymentRoute,
              paymentReference: reference,
              note: dto.note ?? null,
            },
          });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'business.subscription.activate',
        entityType: 'business',
        entityId: businessId,
        businessId,
        after: {
          planCode: plan.code,
          priceLockedEgp: Number(priceLockedEgp),
          status: saved.status,
          endsAt: saved.endsAt,
          paymentRoute: dto.paymentRoute,
          paymentReference: reference,
        },
      });
      return saved;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });

    return {
      businessId,
      status: row.status,
      planCode: plan.code,
      startedAt: row.startedAt,
      priceLockedEgp: Number(row.priceLockedEgp),
      endsAt: row.endsAt,
      paymentRoute: row.paymentRoute,
      paymentReference: row.paymentReference,
    };
  }

  /** Plans are data: platform staff can change a price without a deploy. */
  async updatePlan(
    actorId: string,
    access: Access,
    code: string,
    dto: { nameAr?: string; priceEgp?: number; launchPriceEgp?: number | null; launchEndsAt?: string | null; isActive?: boolean },
  ) {
    this.access.assertPlatform(access);
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { code } });
    if (!plan) throw new NotFoundException({ code: 'PLAN_NOT_FOUND', message: 'Unknown plan' });
    const updated = await this.prisma.subscriptionPlan.update({
      where: { code },
      data: {
        nameAr: dto.nameAr ?? undefined,
        priceEgp: dto.priceEgp == null ? undefined : dto.priceEgp,
        launchPriceEgp: dto.launchPriceEgp === undefined ? undefined : dto.launchPriceEgp,
        launchEndsAt: dto.launchEndsAt === undefined ? undefined : parseLaunchEnd(dto.launchEndsAt),
        isActive: dto.isActive ?? undefined,
      },
    });
    await this.prisma.$transaction(async (tx) => {
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'plan.update',
        entityType: 'subscription_plan',
        entityId: updated.id,
        before: {
          code,
          priceEgp: Number(plan.priceEgp),
          launchPriceEgp: plan.launchPriceEgp == null ? null : Number(plan.launchPriceEgp),
          launchEndsAt: plan.launchEndsAt,
        },
        after: {
          code,
          priceEgp: Number(updated.priceEgp),
          launchPriceEgp: updated.launchPriceEgp == null ? null : Number(updated.launchPriceEgp),
          launchEndsAt: updated.launchEndsAt,
        },
      });
    });
    return {
      code: updated.code,
      nameAr: updated.nameAr,
      durationMonths: updated.durationMonths,
      priceEgp: Number(updated.priceEgp),
      launchPriceEgp: updated.launchPriceEgp == null ? null : Number(updated.launchPriceEgp),
      launchEndsAt: updated.launchEndsAt,
      isActive: updated.isActive,
    };
  }

  /** A brand new business starts on a 14-day trial of the monthly plan. */
  async startTrial(tx: Prisma.TransactionClient, businessId: string) {
    const plan = await tx.subscriptionPlan.findUnique({ where: { code: 'monthly' } });
    if (!plan) return null;
    const now = new Date();
    const trialEndsAt = new Date(now.getTime() + 14 * 86_400_000);
    // The row records what activation would charge today, not the list price, so
    // a stored subscription never disagrees with the amount the centre will pay.
    const { amount } = payableBusinessPlanPrice(plan, now);
    return tx.businessSubscription.create({
      data: {
        businessId,
        planId: plan.id,
        status: 'trialing',
        trialEndsAt,
        priceLockedEgp: amount,
      },
    });
  }

  async forBranch(access: Access, branchId: string) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);
    return this.prisma.branchSubscription.findFirst({
      where: { branchId },
      orderBy: { createdAt: 'desc' },
      include: { plan: true, transactions: { orderBy: { createdAt: 'desc' } } },
    });
  }

  /**
   * Creates a subscription for one branch. The launch price applies while the
   * launch offer is open (cap and window come from the plan row); the additional
   * branch discount applies when the same business already has a running
   * subscription on another branch. Both rules are the owner's approved policy.
   */
  async assign(actorId: string, access: Access, branchId: string, planCode: string) {
    this.access.assertPlatform(access);
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { code: planCode } });
    if (!plan || !plan.isActive) {
      throw new NotFoundException({ code: 'PLAN_NOT_FOUND', message: 'Unknown or inactive plan' });
    }
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });

    const running = await this.prisma.branchSubscription.findFirst({
      where: { branchId, status: { in: ['trialing', 'active'] } },
    });
    if (running) {
      throw new BadRequestException({ code: 'SUBSCRIPTION_EXISTS', message: 'This branch already has a running subscription' });
    }

    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const redemptions = await tx.launchOfferRedemption.count();
      const windowOpen = !plan.effectiveTo || plan.effectiveTo.getTime() > now.getTime();
      const launchApplies =
        plan.isLaunchOffer && plan.launchPriceEgp !== null && redemptions < LAUNCH_BRANCH_CAP && windowOpen;

      const base = launchApplies ? (plan.launchPriceEgp as Prisma.Decimal) : plan.priceEgp;
      const sibling = await tx.branchSubscription.count({
        where: {
          businessId: branch.businessId,
          branchId: { not: branchId },
          status: { in: ['trialing', 'active'] },
        },
      });
      const discountPercent = sibling > 0 ? ADDITIONAL_BRANCH_DISCOUNT_PERCENT : 0;
      const price = base.mul(1 - discountPercent / 100).toDecimalPlaces(2);

      const endsAt = new Date(now);
      endsAt.setMonth(endsAt.getMonth() + plan.durationMonths);

      const subscription = await tx.branchSubscription.create({
        data: {
          businessId: branch.businessId,
          branchId,
          planId: plan.id,
          status: 'active',
          startedAt: now,
          endsAt,
          priceLockedEgp: price,
          discountPercent,
          isLaunchPriceLocked: launchApplies,
        },
      });
      await tx.subscriptionTransaction.create({
        data: { subscriptionId: subscription.id, type: 'new', amountEgp: price, paidAt: null },
      });
      if (launchApplies) {
        await tx.launchOfferRedemption.create({
          data: { branchId, subscriptionId: subscription.id },
        });
      }
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'subscription.assign',
        entityType: 'branch_subscription',
        entityId: subscription.id,
        businessId: branch.businessId,
        branchId,
        after: {
          planCode: plan.code,
          priceEgp: price.toString(),
          discountPercent,
          launchPrice: launchApplies,
        },
      });
      return subscription;
    });
  }
}

/**
 * The launch window arrives from the admin as a plain date (YYYY-MM-DD) and is
 * stored as the end of that day, Cairo time, so the price holds for the whole
 * day the admin picked. Null clears it, which means the offer has no end.
 */
function parseLaunchEnd(value: string | null): Date | null {
  if (value == null || value === '') return null;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T23:59:59+02:00` : value;
  const date = new Date(day);
  if (Number.isNaN(date.getTime())) throw new BadRequestException({ code: 'INVALID_LAUNCH_END', message: 'Use YYYY-MM-DD for the launch window end' });
  return date;
}
