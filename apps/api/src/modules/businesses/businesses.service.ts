import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { BusinessStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { AuditService } from '../audit/audit.service';
import type { Access } from '../../common/types/access.types';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { assertBothCardSides } from './id-card-rule';
import { InviteService } from './invite.service';
import { allocateBranchSlug } from '../../common/branch-slug';

type SocialsInput = { facebook?: string | null; instagram?: string | null; tiktok?: string | null; whatsapp?: string | null };

/** Trimmed, and an empty string means "not given" rather than an empty link. */
const socialsToColumns = (socials?: SocialsInput) => {
  if (!socials) return {};
  const clean = (value?: string | null) => {
    if (value == null) return null;
    const trimmed = String(value).trim();
    return trimmed === '' ? null : trimmed;
  };
  // Only a key the caller actually sent is touched: a partial update must not
  // wipe the rest. An explicit null clears one, an absent key leaves it alone.
  const columns: Record<string, string | null> = {};
  if (socials.facebook !== undefined) columns.socialFacebook = clean(socials.facebook);
  if (socials.instagram !== undefined) columns.socialInstagram = clean(socials.instagram);
  if (socials.tiktok !== undefined) columns.socialTiktok = clean(socials.tiktok);
  if (socials.whatsapp !== undefined) columns.socialWhatsapp = clean(socials.whatsapp);
  return columns;
};

/** Always four keys, so the app can rely on the shape even when nothing is filled. */
export const withSocials = (row: Record<string, any>) => {
  const { socialFacebook, socialInstagram, socialTiktok, socialWhatsapp, ...rest } = row;
  return {
    ...rest,
    socials: {
      facebook: socialFacebook ?? null,
      instagram: socialInstagram ?? null,
      tiktok: socialTiktok ?? null,
      whatsapp: socialWhatsapp ?? null,
    },
  };
};

/** The old single value still maps onto the category catalog. */
const ACTIVITY_TO_CATEGORY: Record<string, string> = {
  barber: 'barber',
  women_salon: 'women_salon',
  makeup_artist: 'makeup',
  care_beauty: 'care',
};

const categorySet = (row: { categories?: { category: { id: string; code: string; nameAr: string } }[] }) =>
  (row.categories ?? []).map((c) => ({ id: c.category.id, code: c.category.code, nameAr: c.category.nameAr }));

const CATEGORY_INCLUDE = {
  categories: { include: { category: { select: { id: true, code: true, nameAr: true } } } },
} as const;

@Injectable()
export class BusinessesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly subscriptions: SubscriptionsService,
    private readonly invite: InviteService,
  ) {}

  async create(
    actorId: string,
    dto: {
      nameAr: string;
      phone: string;
      activityType?: 'barber' | 'women_salon' | 'makeup_artist' | 'care_beauty';
      categoryCodes?: string[];
      ownerName?: string;
      ownerPhone?: string;
      staffCount?: number;
      socials?: SocialsInput;
      branches?: {
        nameAr: string;
        phone: string;
        governorate?: string;
        city?: string;
        area?: string;
        addressLine: string;
        lat?: number;
        lng?: number;
        workingHours?: { weekday: number; opensAt: string; closesAt: string; isClosed?: boolean }[];
      }[];
    },
  ) {
    const owned = await this.prisma.business.count({ where: { ownerUserId: actorId } });
    if (owned >= 3) {
      throw new ForbiddenException({ code: 'BUSINESS_LIMIT', message: 'One account can register up to 3 businesses' });
    }
    return this.prisma.$transaction(async (tx) => {
      const business = await tx.business.create({
        data: {
          ownerUserId: actorId,
          // The centre's own invite code, from the first moment it exists.
          inviteCode: await this.invite.freshCode(),
          nameAr: dto.nameAr,
          phone: dto.phone,
          activityType: dto.activityType ?? null,
          ownerName: dto.ownerName ?? null,
          ownerPhone: dto.ownerPhone ?? null,
          staffCount: dto.staffCount ?? null,
          ...socialsToColumns(dto.socials),
          status: BusinessStatus.pending_review,
          submittedAt: new Date(),
        },
      });
      // The set of categories the business works in. An older client that sends
      // only activityType still lands on the matching category.
      const requested = dto.categoryCodes?.length
        ? [...new Set(dto.categoryCodes)]
        : dto.activityType
          ? [ACTIVITY_TO_CATEGORY[dto.activityType]].filter(Boolean)
          : [];
      const chosen = await this.resolveCategories(tx, requested);
      // A business always works in at least one category: it is how customers
      // find it, and a business in none would be invisible in every list.
      if (!chosen.length) {
        throw new BadRequestException({
          code: 'CATEGORY_REQUIRED',
          message: 'Pick at least one category for the business',
        });
      }
      await tx.businessCategory.createMany({
        data: chosen.map((c) => ({ businessId: business.id, categoryId: c.id })),
      });

      const ownerRole = await tx.role.findUnique({ where: { code: 'business_owner' } });
      if (!ownerRole) throw new Error('role catalog missing: business_owner');
      await tx.userRole.create({
        data: { userId: actorId, roleId: ownerRole.id, businessId: business.id, grantedBy: actorId },
      });
      await this.subscriptions.startTrial(tx, business.id);

      // The branches the owner entered during signup, created with the business so
      // a signup never leaves a business with no branch behind it.
      for (const branchInput of dto.branches ?? []) {
        for (const h of branchInput.workingHours ?? []) {
          if (!h.isClosed && h.opensAt >= h.closesAt) {
            throw new BadRequestException({
              code: 'INVALID_WORKING_HOURS',
              message: 'opensAt must be earlier than closesAt',
              details: { branch: branchInput.nameAr, weekday: h.weekday },
            });
          }
        }
        const branchSlug = await allocateBranchSlug(tx, business.nameAr);
        const branch = await tx.branch.create({
          data: {
            businessId: business.id,
            slug: branchSlug,
            nameAr: branchInput.nameAr,
            phone: branchInput.phone,
            governorate: branchInput.governorate ?? '',
            city: branchInput.city ?? '',
            area: branchInput.area ?? null,
            addressLine: branchInput.addressLine,
            lat: branchInput.lat ?? null,
            lng: branchInput.lng ?? null,
            status: 'draft',
            acceptingBookings: false,
          },
        });
        if (branchInput.workingHours?.length) {
          await tx.branchWorkingHours.createMany({
            data: branchInput.workingHours.map((h) => ({
              branchId: branch.id,
              weekday: h.weekday,
              opensAt: h.opensAt,
              closesAt: h.closesAt,
              isClosed: h.isClosed ?? false,
            })),
          });
        }
        // Most of his market is one chair and the owner in it. The owner is
        // this branch's default employee from the first second, so a service he
        // adds later already has somebody who can take it. No name is written
        // here: the employee reads the owner's own name.
        const alreadyStaffed = await tx.employee.findFirst({
          where: { branchId: branch.id },
          select: { id: true },
        });
        if (!alreadyStaffed) {
          await tx.employee.create({
            data: {
              businessId: business.id,
              branchId: branch.id,
              userId: actorId,
              isDefault: true,
              acceptsBookings: true,
            },
          });
        }
        await this.audit.log(tx, {
          actorUserId: actorId,
          action: 'branch.create',
          entityType: 'branch',
          entityId: branch.id,
          businessId: business.id,
          branchId: branch.id,
          after: { nameAr: branch.nameAr, city: branch.city, status: branch.status },
        });
      }
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'business.create',
        entityType: 'business',
        entityId: business.id,
        businessId: business.id,
        after: { nameAr: business.nameAr, status: business.status },
      });
      return withSocials(business);
    });
  }

  /**
   * A centre closing for good. Only its owner can do this, and only after
   * sending the business name back exactly: it takes everything with it, so a
   * slip of the finger must not be enough.
   */
  async remove(actorId: string, access: Access, businessId: string, dto: { confirmName: string }) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: { id: true, nameAr: true, ownerUserId: true },
    });
    if (!business) throw new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'Unknown business' });
    if (business.ownerUserId !== actorId) {
      throw new ForbiddenException({ code: 'NOT_BUSINESS_OWNER', message: 'Only the owner can delete this business' });
    }
    this.access.assertBusiness(access, businessId);
    if ((dto.confirmName ?? '').trim() !== business.nameAr.trim()) {
      throw new BadRequestException({
        code: 'CONFIRMATION_REQUIRED',
        message: 'Send the business name exactly as it is written to confirm',
      });
    }
    return this.prisma.$transaction(async (tx) => {
      const branches = await tx.branch.findMany({ where: { businessId }, select: { id: true } });
      const branchIds = branches.map((b) => b.id);
      // Explicit order, deepest first: nothing is left behind and nothing the
      // database refuses to cascade stops the delete halfway.
      await tx.queueEntry.deleteMany({ where: { businessId } });
      await tx.booking.deleteMany({ where: { businessId } });
      await tx.appointmentSlot.deleteMany({ where: { businessId } });
      await tx.employee.deleteMany({ where: { businessId } });
      await tx.service.deleteMany({ where: { businessId } });
      if (branchIds.length) {
        await tx.branchWorkingHours.deleteMany({ where: { branchId: { in: branchIds } } });
        await tx.branchHoliday.deleteMany({ where: { branchId: { in: branchIds } } });
        await tx.favorite.deleteMany({ where: { branchId: { in: branchIds } } });
        await tx.$executeRaw`DELETE FROM branch_categories WHERE branch_id = ANY(${branchIds}::uuid[])`;
        await tx.$executeRaw`DELETE FROM branch_subscriptions WHERE branch_id = ANY(${branchIds}::uuid[])`;
      }
      await tx.businessPhoto.deleteMany({ where: { businessId } });
      await tx.$executeRaw`DELETE FROM business_categories WHERE business_id = ${businessId}::uuid`;
      await tx.businessSubscription.deleteMany({ where: { businessId } });
      await tx.branch.deleteMany({ where: { businessId } });
      await tx.business.delete({ where: { id: businessId } });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'business.delete',
        entityType: 'business',
        entityId: businessId,
        businessId: null,
        before: { nameAr: business.nameAr, branches: branchIds.length },
      });
      return { deleted: true, id: businessId, branches: branchIds.length };
    });
  }

  async list(
    access: Access,
    params: { search?: string; status?: BusinessStatus; category?: string; limit: number; offset: number },
  ) {
    const where: Prisma.BusinessWhereInput = { ...this.access.businessFilter(access) };
    if (params.search) where.nameAr = { contains: params.search, mode: 'insensitive' };
    if (params.status) where.status = params.status;
    // Every business that holds the category, whichever of its branches carries it.
    if (params.category) where.categories = { some: { category: { code: params.category } } };
    const [rows, total] = await Promise.all([
      this.prisma.business.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: params.limit,
        skip: params.offset,
        include: { _count: { select: { branches: true } }, ...CATEGORY_INCLUDE },
      }),
      this.prisma.business.count({ where }),
    ]);
    return {
      data: rows.map((row) => ({ ...this.withAvatar(row), categories: categorySet(row) })),
      total,
    };
  }

  async get(access: Access, id: string) {
    const business = await this.prisma.business.findUnique({
      where: { id },
      include: {
        branches: { select: { id: true, nameAr: true, status: true, city: true, area: true } },
        photos: { select: { id: true, position: true, updatedAt: true }, orderBy: { position: 'asc' } },
        ...CATEGORY_INCLUDE,
      },
    });
    if (!business) throw new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'Unknown business' });
    await this.access.assertBusinessVisible(access, business.id);
    const { photos, ...rest } = business;
    // A branch-scoped employee sees the business he works for, but only his own
    // branches inside it.
    const scope = this.access.scope(access);
    const branches =
      scope.all || scope.businessIds.includes(business.id)
        ? business.branches
        : business.branches.filter((branch) => scope.branchIds.includes(branch.id));
    return {
      ...this.withAvatar(rest),
      branches,
      categories: categorySet(business),
      photos: (photos ?? []).map((photo) => ({
        id: photo.id,
        position: photo.position,
        url: `/api/businesses/${business.id}/photos/${photo.id}`,
        updatedAt: photo.updatedAt,
      })),
    };
  }

  /** Never leak the image bytes into JSON; expose a stable URL instead. */
  private withAvatar<T extends { id: string; avatarUpdatedAt?: Date | null; avatarBytes?: unknown }>(row: T) {
    const { avatarBytes: _bytes, ...rest } = row;
    return withSocials({
      ...rest,
      avatarUrl: row.avatarUpdatedAt ? `/api/businesses/${row.id}/avatar` : null,
    });
  }

  async update(
    actorId: string,
    access: Access,
    id: string,
    dto: {
      nameAr?: string;
      phone?: string;
      activityType?: 'barber' | 'women_salon' | 'makeup_artist' | 'care_beauty';
      categoryCodes?: string[];
      ownerName?: string;
      ownerPhone?: string;
      staffCount?: number;
      socials?: SocialsInput;
      branches?: {
        nameAr: string;
        phone: string;
        governorate?: string;
        city?: string;
        area?: string;
        addressLine: string;
        lat?: number;
        lng?: number;
        workingHours?: { weekday: number; opensAt: string; closesAt: string; isClosed?: boolean }[];
      }[];
    },
  ) {
    const before = await this.prisma.business.findUnique({ where: { id }, include: CATEGORY_INCLUDE });
    if (!before) throw new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'Unknown business' });
    this.access.assertBusiness(access, id);
    return this.prisma.$transaction(async (tx) => {
      // Branches are part of signup only; an update changes the profile fields.
      const { branches: _branches, socials, categoryCodes, ...profile } = dto as typeof dto & { socials?: SocialsInput };
      const after = await tx.business.update({ where: { id }, data: { ...profile, ...socialsToColumns(socials) } });
      // A set that is sent replaces the old one; a set that is not sent leaves it alone.
      if (categoryCodes) {
        const chosen = await this.resolveCategories(tx, [...new Set(categoryCodes)]);
        // Never leave a business with no category: the set is replaced, not emptied.
        if (!chosen.length) {
          throw new BadRequestException({
            code: 'CATEGORY_REQUIRED',
            message: 'Pick at least one category for the business',
          });
        }
        await tx.businessCategory.deleteMany({ where: { businessId: id } });
        await tx.businessCategory.createMany({ data: chosen.map((c) => ({ businessId: id, categoryId: c.id })) });
      }
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'business.update',
        entityType: 'business',
        entityId: id,
        businessId: id,
        before: { nameAr: before.nameAr, phone: before.phone, activityType: before.activityType, categories: categorySet(before) },
        after: { nameAr: after.nameAr, phone: after.phone, activityType: after.activityType, categories: categoryCodes ?? categorySet(before) },
      });
      const fresh = await tx.business.findUnique({ where: { id }, include: CATEGORY_INCLUDE });
      return this.withAvatar(fresh ?? after);
    });
  }

  /** Codes to rows, refusing an unknown or inactive one instead of silently dropping it. */
  private async resolveCategories(
    tx: { category: { findMany: (args: unknown) => Promise<{ id: string; code: string }[]> } },
    codes: string[],
  ): Promise<{ id: string; code: string }[]> {
    if (!codes.length) return [];
    const found = await tx.category.findMany({
      where: { code: { in: codes }, isActive: true },
      select: { id: true, code: true },
    });
    const missing = codes.filter((code) => !found.some((c) => c.code === code));
    if (missing.length) {
      throw new BadRequestException({
        code: 'UNKNOWN_CATEGORY',
        message: 'One of these categories does not exist or is not active',
        details: { missing },
      });
    }
    return found;
  }

  /** The business this account owns, for screens that are about "my centre". */
  async ownedBy(userId: string) {
    const business = await this.prisma.business.findFirst({
      where: { ownerUserId: userId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, nameAr: true },
    });
    if (!business) throw new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'This account owns no centre' });
    return business;
  }

  async submit(actorId: string, access: Access, id: string) {
    const before = await this.prisma.business.findUnique({ where: { id } });
    if (!before) throw new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'Unknown business' });
    this.access.assertBusiness(access, id);
    assertBothCardSides(before);
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.business.update({
        where: { id },
        data: { status: BusinessStatus.pending_review, submittedAt: new Date() },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'business.submit',
        entityType: 'business',
        entityId: id,
        businessId: id,
        before: { status: before.status },
        after: { status: after.status },
      });
      return after;
    });
  }

  async review(actorId: string, access: Access, id: string, dto: { decision: 'approved' | 'rejected' | 'needs_info'; reason?: string }) {
    this.access.assertPlatform(access);
    const before = await this.prisma.business.findUnique({ where: { id } });
    if (!before) throw new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'Unknown business' });
    // A centre cannot be approved with half a card: the platform would be signing
    // off on an identity it has only half seen.
    if (dto.decision === 'approved') assertBothCardSides(before);
    // The only review step the platform has must not be able to approve itself.
    if (before.ownerUserId === actorId) {
      throw new ForbiddenException({
        code: 'SELF_REVIEW_NOT_ALLOWED',
        message: 'A business cannot be reviewed by the account that owns it',
      });
    }
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.business.update({
        where: { id },
        data: {
          status: dto.decision as BusinessStatus,
          reviewedBy: actorId,
          reviewedAt: new Date(),
          rejectionReason: dto.decision === 'approved' ? null : dto.reason ?? null,
        },
      });
      // An approved centre is live at once: every branch of it goes active in
      // the same transaction, so nothing is left half open by the approval.
      // A branch can never sit in draft behind an approved business.
      let activated = 0;
      if (dto.decision === 'approved') {
        const rows = await tx.branch.updateMany({
          where: { businessId: id, deletedAt: null },
          data: { status: 'active', acceptingBookings: true },
        });
        activated = rows.count;
      }
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'business.review',
        entityType: 'business',
        entityId: id,
        businessId: id,
        before: { status: before.status },
        after: { status: after.status, reason: dto.reason ?? null, branchesActivated: activated },
      });
      return after;
    });
  }
}
