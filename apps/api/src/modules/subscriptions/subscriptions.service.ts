import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { AuditService } from '../audit/audit.service';
import type { Access } from '../../common/types/access.types';
import { isSubscriptionRunning } from '../../common/subscription-gate';

export const LAUNCH_BRANCH_CAP = 100;
export const ADDITIONAL_BRANCH_DISCOUNT_PERCENT = 50;

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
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
      // The launch discount is a window, not a flag: it applies while the plan
      // has a launch price and the window has no end yet or has not passed.
      const launchWindowOpen = launch != null && (plan.launchEndsAt == null || plan.launchEndsAt.getTime() > now.getTime());
      // What a customer pays today is the payable price. Every per-month figure
      // the app shows is derived from that, never from the full price, so the
      // two never disagree.
      const payable = launchWindowOpen && launch != null ? launch : price;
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
    return {
      businessId,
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
        priceEgp: Number(row.plan.priceEgp),
        monthlyEquivalentEgp: Number((Number(row.plan.priceEgp) / row.plan.durationMonths).toFixed(2)),
      },
      trialEndsAt: row.trialEndsAt,
      startedAt: row.startedAt,
      endsAt: row.endsAt,
      daysLeft: ends == null ? null : Math.max(0, Math.ceil((ends.getTime() - now.getTime()) / 86_400_000)),
      paymentRoute: row.paymentRoute,
      paymentReference: row.paymentReference,
      activatedAt: row.activatedAt,
    };
  }

  /**
   * Platform staff mark a business paid after a bank or wallet transfer. The
   * reference is stored as given; nothing here moves money.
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

    const now = new Date();
    const endsAt = new Date(now);
    endsAt.setMonth(endsAt.getMonth() + plan.durationMonths);

    const current = await this.prisma.businessSubscription.findFirst({ where: { businessId }, orderBy: { createdAt: 'desc' } });
    const row = await this.prisma.$transaction(async (tx) => {
      const saved = current
        ? await tx.businessSubscription.update({
            where: { id: current.id },
            data: {
              planId: plan.id,
              status: 'active',
              startedAt: now,
              endsAt,
              priceLockedEgp: plan.priceEgp,
              activatedAt: now,
              activatedBy: actorId,
              paymentRoute: dto.paymentRoute,
              paymentReference: dto.paymentReference,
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
              priceLockedEgp: plan.priceEgp,
              activatedAt: now,
              activatedBy: actorId,
              paymentRoute: dto.paymentRoute,
              paymentReference: dto.paymentReference,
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
          status: saved.status,
          endsAt: saved.endsAt,
          paymentRoute: dto.paymentRoute,
          paymentReference: dto.paymentReference,
        },
      });
      return saved;
    });

    return {
      businessId,
      status: row.status,
      planCode: plan.code,
      startedAt: row.startedAt,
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
    return tx.businessSubscription.create({
      data: {
        businessId,
        planId: plan.id,
        status: 'trialing',
        trialEndsAt,
        priceLockedEgp: plan.priceEgp,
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
