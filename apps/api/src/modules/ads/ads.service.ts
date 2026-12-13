import { BadRequestException, Injectable, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { publiclyVisibleBusinessWhere } from '../../common/subscription-gate';

export const AD_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const AD_IMAGE_WIDTH = 1200;
export const PUBLIC_AD_LIMIT = 20;

export type AdInput = {
  titleAr?: string;
  bodyAr?: string | null;
  startsAt?: string;
  endsAt?: string;
  sortOrder?: number;
  isActive?: boolean;
  businessId?: string | null;
  branchId?: string | null;
};

/**
 * Platform announcements. They are shown as a strip when the app opens, to any
 * account including a guest, and they run only inside their own date range.
 * Nothing here is per-user: one ad is one card for everybody.
 */
@Injectable()
export class AdsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private shape(ad: any) {
    return {
      id: ad.id,
      titleAr: ad.titleAr,
      bodyAr: ad.bodyAr,
      imageUrl: ad.imageUpdatedAt ? `/api/public/ads/${ad.id}/image` : null,
      startsAt: ad.startsAt,
      endsAt: ad.endsAt,
      isActive: ad.isActive,
      sortOrder: ad.sortOrder,
      business: ad.business ? { id: ad.business.id, nameAr: ad.business.nameAr } : null,
      branch: ad.branch
        ? { id: ad.branch.id, nameAr: ad.branch.nameAr, city: ad.branch.city, area: ad.branch.area, businessId: ad.branch.businessId }
        : null,
    };
  }

  private include = {
    business: { select: { id: true, nameAr: true } },
    branch: { select: { id: true, nameAr: true, city: true, area: true, businessId: true } },
  } as const;

  /**
   * What the app shows. An ad for a venue that is not publicly visible is not
   * shown either, so a lapsed business never rides an ad back into the app.
   */
  async listPublic(now: Date = new Date()) {
    const rows = await this.prisma.ad.findMany({
      where: {
        isActive: true,
        startsAt: { lte: now },
        endsAt: { gte: now },
        AND: [
          { OR: [{ branchId: null }, { branch: { status: 'active', deletedAt: null, business: publiclyVisibleBusinessWhere(now) } }] },
          { OR: [{ businessId: null }, { business: publiclyVisibleBusinessWhere(now) }] },
        ],
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      take: PUBLIC_AD_LIMIT,
      include: this.include,
    });
    return { data: rows.map((row) => this.shape(row)) };
  }

  /** Platform staff see everything, including ads that are off or out of range. */
  async listAll() {
    const rows = await this.prisma.ad.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      include: this.include,
    });
    const now = new Date();
    return {
      data: rows.map((row) => ({
        ...this.shape(row),
        // One word the admin list can trust instead of doing date maths itself.
        state: !row.isActive ? 'off' : row.startsAt > now ? 'scheduled' : row.endsAt < now ? 'finished' : 'running',
      })),
    };
  }

  private parseRange(input: AdInput, current?: { startsAt: Date; endsAt: Date }) {
    const startsAt = input.startsAt === undefined ? current?.startsAt : new Date(input.startsAt);
    const endsAt = input.endsAt === undefined ? current?.endsAt : new Date(input.endsAt);
    if (!startsAt || Number.isNaN(startsAt.getTime())) {
      throw new BadRequestException({ code: 'AD_START_INVALID', message: 'startsAt must be an ISO date' });
    }
    if (!endsAt || Number.isNaN(endsAt.getTime())) {
      throw new BadRequestException({ code: 'AD_END_INVALID', message: 'endsAt must be an ISO date' });
    }
    if (endsAt.getTime() <= startsAt.getTime()) {
      throw new BadRequestException({ code: 'AD_RANGE_INVALID', message: 'The ad has to end after it starts' });
    }
    return { startsAt, endsAt };
  }

  private async assertVenue(input: AdInput) {
    if (input.businessId) {
      const business = await this.prisma.business.findUnique({ where: { id: input.businessId }, select: { id: true } });
      if (!business) throw new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'Unknown business' });
    }
    if (input.branchId) {
      const branch = await this.prisma.branch.findUnique({ where: { id: input.branchId }, select: { id: true, businessId: true } });
      if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
      // A branch link implies its business, so tapping the card always resolves.
      if (!input.businessId) return branch.businessId;
    }
    return input.businessId ?? null;
  }

  async create(actorId: string, input: AdInput) {
    if (!input.titleAr || !input.titleAr.trim()) {
      throw new BadRequestException({ code: 'AD_TITLE_REQUIRED', message: 'Every ad needs a title' });
    }
    const range = this.parseRange(input);
    const businessId = await this.assertVenue(input);
    const created = await this.prisma.ad.create({
      data: {
        titleAr: input.titleAr.trim(),
        bodyAr: input.bodyAr?.trim() || null,
        startsAt: range.startsAt,
        endsAt: range.endsAt,
        sortOrder: input.sortOrder ?? 0,
        isActive: input.isActive ?? true,
        businessId,
        branchId: input.branchId ?? null,
        createdBy: actorId,
      },
      include: this.include,
    });
    await this.audit.log(this.prisma, {
      actorUserId: actorId,
      action: 'ad.create',
      entityType: 'ad',
      entityId: created.id,
      after: { titleAr: created.titleAr, startsAt: created.startsAt, endsAt: created.endsAt, businessId: created.businessId, branchId: created.branchId },
    });
    return this.shape(created);
  }

  async update(actorId: string, id: string, input: AdInput) {
    const before = await this.prisma.ad.findUnique({ where: { id } });
    if (!before) throw new NotFoundException({ code: 'AD_NOT_FOUND', message: 'Unknown ad' });
    const range = this.parseRange(input, { startsAt: before.startsAt, endsAt: before.endsAt });
    const businessId =
      input.branchId === undefined && input.businessId === undefined ? before.businessId : await this.assertVenue(input);
    const updated = await this.prisma.ad.update({
      where: { id },
      data: {
        titleAr: input.titleAr?.trim() ?? undefined,
        bodyAr: input.bodyAr === undefined ? undefined : input.bodyAr?.trim() || null,
        startsAt: range.startsAt,
        endsAt: range.endsAt,
        sortOrder: input.sortOrder ?? undefined,
        isActive: input.isActive ?? undefined,
        businessId,
        branchId: input.branchId === undefined ? undefined : input.branchId,
      },
      include: this.include,
    });
    await this.audit.log(this.prisma, {
      actorUserId: actorId,
      action: 'ad.update',
      entityType: 'ad',
      entityId: id,
      before: { titleAr: before.titleAr, isActive: before.isActive, startsAt: before.startsAt, endsAt: before.endsAt },
      after: { titleAr: updated.titleAr, isActive: updated.isActive, startsAt: updated.startsAt, endsAt: updated.endsAt },
    });
    return this.shape(updated);
  }

  async remove(actorId: string, id: string) {
    const before = await this.prisma.ad.findUnique({ where: { id }, select: { id: true, titleAr: true } });
    if (!before) throw new NotFoundException({ code: 'AD_NOT_FOUND', message: 'Unknown ad' });
    await this.prisma.ad.delete({ where: { id } });
    await this.audit.log(this.prisma, {
      actorUserId: actorId,
      action: 'ad.delete',
      entityType: 'ad',
      entityId: id,
      before: { titleAr: before.titleAr },
    });
    return { id, deleted: true };
  }

  /** Image upload: raw body, decoded by sharp, normalised to 1200px WebP. */
  async setImage(actorId: string, id: string, input: Buffer) {
    const ad = await this.prisma.ad.findUnique({ where: { id }, select: { id: true } });
    if (!ad) throw new NotFoundException({ code: 'AD_NOT_FOUND', message: 'Unknown ad' });
    if (!Buffer.isBuffer(input) || input.length === 0) {
      throw new BadRequestException({ code: 'AD_IMAGE_EMPTY', message: 'Send the image as the request body' });
    }
    if (input.length > AD_IMAGE_MAX_BYTES) {
      throw new PayloadTooLargeException({
        code: 'AD_IMAGE_TOO_LARGE',
        message: 'The image is larger than 2 MB',
        details: { maxBytes: AD_IMAGE_MAX_BYTES },
      });
    }
    let normalised: Buffer;
    try {
      normalised = await sharp(input, { failOn: 'error' })
        .rotate()
        .resize({ width: AD_IMAGE_WIDTH, withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
    } catch {
      throw new BadRequestException({ code: 'AD_IMAGE_INVALID', message: 'That file is not a readable image' });
    }
    const now = new Date();
    await this.prisma.ad.update({
      where: { id },
      data: { imageBytes: new Uint8Array(normalised), imageContentType: 'image/webp', imageUpdatedAt: now },
    });
    await this.audit.log(this.prisma, {
      actorUserId: actorId,
      action: 'ad.image',
      entityType: 'ad',
      entityId: id,
      after: { bytes: normalised.length },
    });
    return { id, imageUrl: `/api/public/ads/${id}/image`, bytes: normalised.length };
  }

  async clearImage(actorId: string, id: string) {
    const ad = await this.prisma.ad.findUnique({ where: { id }, select: { id: true } });
    if (!ad) throw new NotFoundException({ code: 'AD_NOT_FOUND', message: 'Unknown ad' });
    await this.prisma.ad.update({
      where: { id },
      data: { imageBytes: null, imageContentType: null, imageUpdatedAt: null },
    });
    await this.audit.log(this.prisma, { actorUserId: actorId, action: 'ad.image.clear', entityType: 'ad', entityId: id });
    return { id, imageUrl: null };
  }

  async readImage(id: string) {
    const ad = await this.prisma.ad.findUnique({
      where: { id },
      select: { imageBytes: true, imageContentType: true, imageUpdatedAt: true },
    });
    if (!ad?.imageBytes || !ad.imageUpdatedAt) return null;
    return { bytes: Buffer.from(ad.imageBytes), contentType: ad.imageContentType ?? 'image/webp', updatedAt: ad.imageUpdatedAt };
  }
}
