import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { BookingStatus, Prisma, ReviewStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AccessService } from '../rbac/access.service';
import type { Access } from '../../common/types/access.types';

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
  ) {}

  /**
   * The stored aggregate on the branch. Recalculated inside the same
   * transaction as the review write, so a branch card or a search result never
   * has to count reviews while serving a request.
   */
  async recompute(branchId: string, db: Prisma.TransactionClient | PrismaService = this.prisma) {
    const agg = await db.review.aggregate({
      where: { branchId, status: ReviewStatus.published },
      _avg: { rating: true },
      _count: { _all: true },
    });
    const average = agg._avg.rating === null ? null : new Prisma.Decimal(agg._avg.rating.toFixed(2));
    await db.branch.update({
      where: { id: branchId },
      data: { ratingAverage: average, ratingCount: agg._count._all },
    });
    return { average: average?.toString() ?? null, count: agg._count._all };
  }

  async createForBooking(
    userId: string,
    bookingId: string,
    dto: { rating: number; comment?: string },
  ) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Unknown booking' });
    if (booking.customerUserId !== userId) {
      throw new ForbiddenException({ code: 'BOOKING_NOT_YOURS', message: 'This booking belongs to another account' });
    }
    if (booking.status !== BookingStatus.completed) {
      throw new BadRequestException({
        code: 'BOOKING_NOT_COMPLETED',
        message: 'A review can only be written after the service is completed',
        details: { status: booking.status },
      });
    }
    const existing = await this.prisma.review.findUnique({ where: { bookingId } });
    if (existing) {
      throw new ConflictException({ code: 'REVIEW_EXISTS', message: 'This booking already has a review' });
    }

    return this.prisma.$transaction(async (tx) => {
      const review = await tx.review.create({
        data: {
          businessId: booking.businessId,
          branchId: booking.branchId,
          bookingId,
          customerUserId: userId,
          rating: dto.rating,
          comment: dto.comment ?? null,
          status: ReviewStatus.published,
        },
      });
      const aggregate = await this.recompute(booking.branchId, tx);
      await this.audit.log(tx, {
        actorUserId: userId,
        action: 'review.create',
        entityType: 'review',
        entityId: review.id,
        businessId: booking.businessId,
        branchId: booking.branchId,
        after: { rating: review.rating, status: review.status, average: aggregate.average },
      });
      return { review, branchRating: aggregate };
    });
  }

  /** Hiding a comment keeps the row and its rating history, it only removes it from the aggregate. */
  async moderate(actorId: string, access: Access, reviewId: string, status: ReviewStatus, reason?: string) {
    const review = await this.prisma.review.findUnique({ where: { id: reviewId } });
    if (!review) throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Unknown review' });
    if (!access.isPlatform) {
      this.access.assertBranch(access, { id: review.branchId, businessId: review.businessId });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.review.update({ where: { id: reviewId }, data: { status } });
      const aggregate = await this.recompute(review.branchId, tx);
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'review.moderate',
        entityType: 'review',
        entityId: reviewId,
        businessId: review.businessId,
        branchId: review.branchId,
        before: { status: review.status },
        after: { status: updated.status, reason: reason ?? null, average: aggregate.average },
      });
      return { review: updated, branchRating: aggregate };
    });
  }

  async listForBranch(access: Access, branchId: string, q: { limit: number; offset: number }) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);
    const where: Prisma.ReviewWhereInput = { branchId };
    const [data, total] = await Promise.all([
      this.prisma.review.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: q.limit,
        skip: q.offset,
        select: {
          id: true,
          rating: true,
          comment: true,
          status: true,
          createdAt: true,
          customerUserId: true,
          bookingId: true,
          // Who wrote it, so the owner reads a name against the rating instead
          // of a bare number. Name and phone only: the review list needs
          // nothing else from the customer record.
          customer: { select: { fullName: true, phone: true } },
        },
      }),
      this.prisma.review.count({ where }),
    ]);
    return { data, total };
  }
}
