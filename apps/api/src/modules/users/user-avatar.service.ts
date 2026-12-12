import { BadRequestException, Injectable, PayloadTooLargeException } from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../../common/prisma/prisma.service';

export const USER_AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const USER_AVATAR_SIZE = 512;

@Injectable()
export class UserAvatarService {
  constructor(private readonly prisma: PrismaService) {}

  async set(userId: string, input: Buffer) {
    if (!Buffer.isBuffer(input) || input.length === 0) {
      throw new BadRequestException({ code: 'AVATAR_EMPTY', message: 'Send the image as the request body' });
    }
    if (input.length > USER_AVATAR_MAX_BYTES) {
      throw new PayloadTooLargeException({
        code: 'AVATAR_TOO_LARGE',
        message: 'The image is larger than 2 MB',
        details: { maxBytes: USER_AVATAR_MAX_BYTES },
      });
    }
    let normalised: Buffer;
    try {
      const image = sharp(input, { failOn: 'error' });
      const metadata = await image.metadata();
      if (!metadata.width || !metadata.height) throw new Error('no dimensions');
      normalised = await image
        .rotate()
        .resize(USER_AVATAR_SIZE, USER_AVATAR_SIZE, { fit: 'cover', position: 'centre' })
        .webp({ quality: 82 })
        .toBuffer();
    } catch {
      throw new BadRequestException({ code: 'AVATAR_INVALID_IMAGE', message: 'The file is not a readable image' });
    }
    const row = await this.prisma.user.update({
      where: { id: userId },
      data: {
        avatarBytes: new Uint8Array(normalised),
        avatarContentType: 'image/webp',
        avatarUpdatedAt: new Date(),
      },
      select: { id: true, avatarUpdatedAt: true },
    });
    return { id: row.id, bytes: normalised.length, updatedAt: row.avatarUpdatedAt };
  }

  async clear(userId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { avatarBytes: null, avatarContentType: null, avatarUpdatedAt: null },
    });
    return { id: userId, avatarUrl: null };
  }

  async read(userId: string) {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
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
