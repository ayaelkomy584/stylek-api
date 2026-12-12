import { BadRequestException, Injectable, PayloadTooLargeException } from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_SIZE = 512;

export type StoredAvatar = {
  bytes: Buffer;
  contentType: string;
  updatedAt: Date;
};

/**
 * One optional profile avatar per business, stored as bytes in the database.
 * No bucket, no object storage, no keys. Every upload is decoded by sharp, so a
 * file that is not really an image never reaches the table, and every stored
 * image is normalised to 512x512 WebP before it is written.
 */
@Injectable()
export class AvatarService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async set(actorId: string, businessId: string, input: Buffer) {
    if (!Buffer.isBuffer(input) || input.length === 0) {
      throw new BadRequestException({ code: 'AVATAR_EMPTY', message: 'Send the image as the request body' });
    }
    if (input.length > AVATAR_MAX_BYTES) {
      throw new PayloadTooLargeException({
        code: 'AVATAR_TOO_LARGE',
        message: 'The image is larger than 2 MB',
        details: { maxBytes: AVATAR_MAX_BYTES },
      });
    }

    let normalised: Buffer;
    try {
      const image = sharp(input, { failOn: 'error' });
      const metadata = await image.metadata();
      if (!metadata.width || !metadata.height) {
        throw new Error('no dimensions');
      }
      normalised = await image
        .rotate()
        .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover', position: 'centre' })
        .webp({ quality: 82 })
        .toBuffer();
    } catch {
      throw new BadRequestException({ code: 'AVATAR_INVALID_IMAGE', message: 'The file is not a readable image' });
    }

    return this.prisma.$transaction(async (tx) => {
      const business = await tx.business.update({
        where: { id: businessId },
        data: {
          avatarBytes: new Uint8Array(normalised),
          avatarContentType: 'image/webp',
          avatarUpdatedAt: new Date(),
        },
        select: { id: true, avatarUpdatedAt: true },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'business.avatar.set',
        entityType: 'business',
        entityId: businessId,
        businessId,
        after: { bytes: normalised.length, contentType: 'image/webp', size: AVATAR_SIZE },
      });
      return { id: business.id, bytes: normalised.length, updatedAt: business.avatarUpdatedAt };
    });
  }

  async clear(actorId: string, businessId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.business.update({
        where: { id: businessId },
        data: { avatarBytes: null, avatarContentType: null, avatarUpdatedAt: null },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'business.avatar.clear',
        entityType: 'business',
        entityId: businessId,
        businessId,
      });
      return { id: businessId, avatarUrl: null };
    });
  }

  async read(businessId: string): Promise<StoredAvatar | null> {
    const row = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: { avatarBytes: true, avatarContentType: true, avatarUpdatedAt: true },
    });
    if (!row?.avatarBytes || !row.avatarContentType || !row.avatarUpdatedAt) return null;
    return {
      bytes: Buffer.from(row.avatarBytes),
      contentType: row.avatarContentType,
      updatedAt: row.avatarUpdatedAt,
    };
  }
}
