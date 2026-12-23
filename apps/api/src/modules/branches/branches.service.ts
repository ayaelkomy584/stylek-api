import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { BranchStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { branchLinks } from '../../common/branch-links';
import { allocateBranchSlug } from '../../common/branch-slug';
import { AccessService } from '../rbac/access.service';
import { AuditService } from '../audit/audit.service';
import type { Access } from '../../common/types/access.types';

export type CreateBranchInput = {
  nameAr: string;
  phone: string;
  governorate: string;
  city: string;
  area?: string;
  addressLine: string;
  lat?: number;
  lng?: number;
};

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async create(actorId: string, access: Access, businessId: string, dto: CreateBranchInput) {
    this.access.assertBusiness(access, businessId);
    return this.prisma.$transaction(async (tx) => {
      const business = await tx.business.findUniqueOrThrow({
        where: { id: businessId },
        select: { nameAr: true },
      });
      const slug = await allocateBranchSlug(tx, business.nameAr);
      const branch = await tx.branch.create({
        data: {
          businessId,
          slug,
          nameAr: dto.nameAr,
          phone: dto.phone,
          governorate: dto.governorate,
          city: dto.city,
          area: dto.area ?? null,
          addressLine: dto.addressLine,
          lat: dto.lat ?? null,
          lng: dto.lng ?? null,
          status: BranchStatus.draft,
          acceptingBookings: false,
        },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'branch.create',
        entityType: 'branch',
        entityId: branch.id,
        businessId,
        branchId: branch.id,
        after: { nameAr: branch.nameAr, city: branch.city, status: branch.status },
      });
      return branch;
    });
  }

  async listForBusiness(access: Access, businessId: string, q: { limit: number; offset: number }) {
    await this.access.assertBusinessVisible(access, businessId);
    const where: Prisma.BranchWhereInput = { businessId, ...this.access.branchFilter(access) };
    const [data, total] = await Promise.all([
      this.prisma.branch.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        take: q.limit,
        skip: q.offset,
        include: { _count: { select: { services: true, employees: true } } },
      }),
      this.prisma.branch.count({ where }),
    ]);
    return { data: data.map((row) => ({ ...row, ...branchLinks(row) })), total };
  }

  async listAccessible(access: Access, q: { city?: string; limit: number; offset: number }) {
    const where: Prisma.BranchWhereInput = { ...this.access.branchFilter(access) };
    if (q.city) where.city = q.city;
    const [data, total] = await Promise.all([
      this.prisma.branch.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        take: q.limit,
        skip: q.offset,
        include: {
          business: {
            select: {
              id: true,
              nameAr: true,
              status: true,
              avatarUpdatedAt: true,
              photos: { select: { id: true, position: true }, orderBy: { position: 'asc' } },
            },
          },
          categories: { include: { category: { select: { code: true, nameAr: true } } } },
        },
      }),
      this.prisma.branch.count({ where }),
    ]);
    return {
      data: data.map(({ business, ...branch }) => ({
        ...branch,
        ...branchLinks(branch),
        business: business
          ? {
              id: business.id,
              nameAr: business.nameAr,
              status: business.status,
              avatarUrl: business.avatarUpdatedAt ? `/api/businesses/${business.id}/avatar` : null,
              photos: (business.photos ?? []).map((photo) => ({
                id: photo.id,
                position: photo.position,
                url: `/api/businesses/${business.id}/photos/${photo.id}`,
              })),
            }
          : null,
      })),
      total,
    };
  }

  async get(access: Access, branchId: string) {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      include: {
        business: { select: { id: true, nameAr: true, status: true } },
        workingHours: { orderBy: [{ weekday: 'asc' }, { opensAt: 'asc' }] },
        categories: { include: { category: true } },
      },
    });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);
    return { ...branch, ...branchLinks(branch) };
  }

  async update(
    actorId: string,
    access: Access,
    branchId: string,
    dto: Partial<CreateBranchInput> & { acceptingBookings?: boolean; status?: BranchStatus; freeCancelHours?: number | null },
  ) {
    const before = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!before) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, before);
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.branch.update({
        where: { id: branchId },
        data: {
          nameAr: dto.nameAr ?? undefined,
          phone: dto.phone ?? undefined,
          governorate: dto.governorate ?? undefined,
          city: dto.city ?? undefined,
          area: dto.area ?? undefined,
          addressLine: dto.addressLine ?? undefined,
          lat: dto.lat ?? undefined,
          lng: dto.lng ?? undefined,
          acceptingBookings: dto.acceptingBookings ?? undefined,
          status: dto.status ?? undefined,
          // null is a real value here: it means no cancellation window.
          freeCancelHours: dto.freeCancelHours === undefined ? undefined : dto.freeCancelHours,
        },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'branch.update',
        entityType: 'branch',
        entityId: branchId,
        businessId: before.businessId,
        branchId,
        before: { nameAr: before.nameAr, acceptingBookings: before.acceptingBookings, status: before.status, freeCancelHours: before.freeCancelHours },
        after: { nameAr: after.nameAr, acceptingBookings: after.acceptingBookings, status: after.status, freeCancelHours: after.freeCancelHours },
      });
      return after;
    });
  }

  async setWorkingHours(
    actorId: string,
    access: Access,
    branchId: string,
    hours: { weekday: number; opensAt: string; closesAt: string; isClosed?: boolean }[],
  ) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);
    for (const h of hours) {
      if (h.isClosed) continue;
      if (h.opensAt >= h.closesAt) {
        throw new BadRequestException({
          code: 'INVALID_WORKING_HOURS',
          message: 'opensAt must be earlier than closesAt',
          details: { weekday: h.weekday },
        });
      }
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.branchWorkingHours.deleteMany({ where: { branchId } });
      await tx.branchWorkingHours.createMany({
        data: hours.map((h) => ({
          branchId,
          weekday: h.weekday,
          opensAt: h.opensAt,
          closesAt: h.closesAt,
          isClosed: h.isClosed ?? false,
        })),
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'branch.working_hours.set',
        entityType: 'branch',
        entityId: branchId,
        businessId: branch.businessId,
        branchId,
        after: { days: hours.length },
      });
      return tx.branchWorkingHours.findMany({ where: { branchId }, orderBy: [{ weekday: 'asc' }, { opensAt: 'asc' }] });
    });
  }

  /**
   * Removes a branch. The row stays so its past bookings keep reading, but it
   * disappears from every list, the public payload and the availability search.
   * A branch with bookings still to come is refused rather than silently hidden.
   */
  async deleteBranch(actorId: string, access: Access, branchId: string) {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, businessId: true, nameAr: true, deletedAt: true },
    });
    if (!branch || branch.deletedAt) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);

    const future = await this.prisma.booking.count({
      where: {
        branchId,
        status: { in: ['pending', 'deposit_pending', 'confirmed', 'approaching', 'in_service'] },
        OR: [{ scheduledAt: { gte: new Date() } }, { scheduledAt: null }],
      },
    });
    if (future > 0) {
      throw new ConflictException({
        code: 'BRANCH_HAS_FUTURE_BOOKINGS',
        message: 'This branch still has bookings to come',
        details: { bookings: future },
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.branch.update({
        where: { id: branchId },
        data: { deletedAt: new Date(), acceptingBookings: false },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'branch.delete',
        entityType: 'branch',
        entityId: branchId,
        businessId: branch.businessId,
        branchId,
        before: { nameAr: branch.nameAr },
      });
    });
    return { id: branchId, deleted: true };
  }
}
