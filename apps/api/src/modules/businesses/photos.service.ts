import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

/// Raw body ceiling. The parser above this route allows 6 MB so the service can
/// answer a clean 413 instead of the parser killing the request first.
export const PHOTO_MAX_BYTES = 4 * 1024 * 1024;
/// A shop can show up to eight photos. The slot number is what the app orders by.
export const PHOTO_MAX_COUNT = 8;
/// Long edge after normalisation. Enough for a phone screen, small enough to keep
/// eight of them in the database without eating the free Postgres allowance.
export const PHOTO_MAX_EDGE = 1600;

export type StoredPhoto = { bytes: Buffer; contentType: string; updatedAt: Date };

/**
 * The shop's own photos, stored as bytes in the database beside the avatar.
 * Every upload is decoded by sharp, so a file that is not really an image never
 * reaches the table, and every stored photo is normalised to WebP first.
 */
@Injectable()
export class PhotosService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private async normalise(input: Buffer): Promise<Buffer> {
    if (!Buffer.isBuffer(input) || input.length === 0) {
      throw new BadRequestException({ code: 'PHOTO_EMPTY', message: 'Send the image as the request body' });
    }
    if (input.length > PHOTO_MAX_BYTES) {
      throw new PayloadTooLargeException({
        code: 'PHOTO_TOO_LARGE',
        message: 'The image is larger than 4 MB',
        details: { maxBytes: PHOTO_MAX_BYTES },
      });
    }
    try {
      const image = sharp(input, { failOn: 'error' });
      const metadata = await image.metadata();
      if (!metadata.width || !metadata.height || !metadata.format) {
        throw new Error('no dimensions');
      }
      return await image
        .rotate()
        .resize({ width: PHOTO_MAX_EDGE, height: PHOTO_MAX_EDGE, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
    } catch {
      throw new BadRequestException({ code: 'PHOTO_INVALID_IMAGE', message: 'The file is not a readable image' });
    }
  }

  url(businessId: string, photoId: string) {
    return `/api/businesses/${businessId}/photos/${photoId}`;
  }

  async list(businessId: string) {
    const rows = await this.prisma.businessPhoto.findMany({
      where: { businessId },
      orderBy: { position: 'asc' },
      select: { id: true, position: true, updatedAt: true },
    });
    return rows.map((row) => ({
      id: row.id,
      position: row.position,
      url: this.url(businessId, row.id),
      updatedAt: row.updatedAt,
    }));
  }

  async add(actorId: string, businessId: string, input: Buffer) {
    const bytes = await this.normalise(input);
    return this.prisma.$transaction(async (tx) => {
      const used = await tx.businessPhoto.findMany({ where: { businessId }, select: { position: true } });
      if (used.length >= PHOTO_MAX_COUNT) {
        throw new ConflictException({
          code: 'PHOTO_LIMIT_REACHED',
          message: `A business can have up to ${PHOTO_MAX_COUNT} photos`,
          details: { maxPhotos: PHOTO_MAX_COUNT },
        });
      }
      const taken = new Set(used.map((row) => row.position));
      let position = 0;
      while (taken.has(position)) position += 1;
      const row = await tx.businessPhoto.create({
        data: {
          businessId,
          position,
          imageBytes: new Uint8Array(bytes),
          contentType: 'image/webp',
        },
        select: { id: true, position: true, updatedAt: true },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'business.photo.add',
        entityType: 'business_photo',
        entityId: row.id,
        businessId,
        after: { position: row.position, bytes: bytes.length, contentType: 'image/webp' },
      });
      return {
        id: row.id,
        position: row.position,
        url: this.url(businessId, row.id),
        updatedAt: row.updatedAt,
        bytes: bytes.length,
      };
    });
  }

  async replace(actorId: string, businessId: string, photoId: string, input: Buffer) {
    const bytes = await this.normalise(input);
    const existing = await this.prisma.businessPhoto.findFirst({
      where: { id: photoId, businessId },
      select: { id: true, position: true },
    });
    if (!existing) throw new NotFoundException({ code: 'PHOTO_NOT_FOUND', message: 'Unknown photo' });
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.businessPhoto.update({
        where: { id: photoId },
        data: { imageBytes: new Uint8Array(bytes), contentType: 'image/webp' },
        select: { id: true, position: true, updatedAt: true },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'business.photo.replace',
        entityType: 'business_photo',
        entityId: row.id,
        businessId,
        after: { position: row.position, bytes: bytes.length, contentType: 'image/webp' },
      });
      return {
        id: row.id,
        position: row.position,
        url: this.url(businessId, row.id),
        updatedAt: row.updatedAt,
        bytes: bytes.length,
      };
    });
  }

  async remove(actorId: string, businessId: string, photoId: string) {
    const existing = await this.prisma.businessPhoto.findFirst({
      where: { id: photoId, businessId },
      select: { id: true, position: true },
    });
    if (!existing) throw new NotFoundException({ code: 'PHOTO_NOT_FOUND', message: 'Unknown photo' });
    return this.prisma.$transaction(async (tx) => {
      await tx.businessPhoto.delete({ where: { id: photoId } });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'business.photo.remove',
        entityType: 'business_photo',
        entityId: photoId,
        businessId,
        before: { position: existing.position },
      });
      return { id: photoId, deleted: true, photos: await this.list(businessId) };
    });
  }

  async read(businessId: string, photoId: string): Promise<StoredPhoto | null> {
    const row = await this.prisma.businessPhoto.findFirst({
      where: { id: photoId, businessId },
      select: { imageBytes: true, contentType: true, updatedAt: true },
    });
    if (!row?.imageBytes || !row.contentType) return null;
    return { bytes: Buffer.from(row.imageBytes), contentType: row.contentType, updatedAt: row.updatedAt };
  }
}
