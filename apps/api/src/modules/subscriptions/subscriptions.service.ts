import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { AuditService } from '../audit/audit.service';
import type { Access } from '../../common/types/access.types';

export const LAUNCH_BRANCH_CAP = 100;
export const ADDITIONAL_BRANCH_DISCOUNT_PERCENT = 50;

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  plans() {
    return this.prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { durationMonths: 'asc' },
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
