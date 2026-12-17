import { BadRequestException, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { PERMISSIONS } from '../rbac/permissions';
import type { Access } from '../../common/types/access.types';

export const ID_CARD_MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = ['image/png', 'image/jpeg', 'image/webp'];

/**
 * The business owner's ID card. Private by design: there is no public route and
 * no public URL. Only the owner (or platform staff) can read it back, and the
 * bytes never leave the database through discovery or any listing.
 */
@ApiTags('businesses')
@Controller('businesses')
export class IdCardController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  @Post(':id/id-card')
  @Permissions(PERMISSIONS.businessUpdate)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Upload or replace the business ID card photo (private)',
    description: `Raw image body (png, jpeg or webp), max 5 MB. Stored in the database; readable only by the owner and platform staff.`,
  })
  async upload(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Req() req: Request & { access: Access },
    @Query('side') sideRaw?: string,
  ) {
    const side = parseSide(sideRaw);
    await this.requireOwned(req.access, id, user.id);
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw new BadRequestException({ code: 'IMAGE_REQUIRED', message: 'Send the image as the raw request body' });
    }
    if (body.length > ID_CARD_MAX_BYTES) {
      throw new BadRequestException({
        code: 'IMAGE_TOO_LARGE',
        message: 'The image is larger than 5 MB',
        details: { maxBytes: ID_CARD_MAX_BYTES },
      });
    }
    const contentType = detectImage(body);
    if (!contentType || !ALLOWED.includes(contentType)) {
      throw new BadRequestException({ code: 'IMAGE_TYPE', message: 'Only png, jpeg or webp images are accepted' });
    }
    // One update, one shape: both sides' columns come back whichever side was
    // written, so the response below never has to know which branch ran.
    const updated = await this.prisma.business.update({
      where: { id },
      data:
        side === 'back'
          ? {
              idCardBackBytes: new Uint8Array(body),
              idCardBackContentType: contentType,
              idCardBackUpdatedAt: new Date(),
            }
          : { idCardBytes: new Uint8Array(body), idCardContentType: contentType, idCardUpdatedAt: new Date() },
      select: {
        id: true,
        idCardUpdatedAt: true,
        idCardContentType: true,
        idCardBackUpdatedAt: true,
        idCardBackContentType: true,
      },
    });
    const uploadedAt = side === 'back' ? updated.idCardBackUpdatedAt : updated.idCardUpdatedAt;
    const storedType = side === 'back' ? updated.idCardBackContentType : updated.idCardContentType;
    return {
      businessId: updated.id,
      side,
      uploadedAt,
      contentType: storedType,
      bytes: body.length,
      actor: user.id,
    };
  }

  @Get(':id/id-card')
  @Permissions(PERMISSIONS.businessRead)
  @ApiBearerAuth('access-token')
  @ApiProduces('image/jpeg')
  @ApiOperation({ summary: 'Read the business ID card photo (owner or platform staff only)' })
  async serve(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Req() req: Request & { access: Access },
    @Res() res: Response,
    @Query('side') sideRaw?: string,
  ) {
    const side = parseSide(sideRaw);
    await this.requireOwned(req.access, id, user.id);
    const row = await this.prisma.business.findUnique({
      where: { id },
      select: {
        idCardBytes: true,
        idCardContentType: true,
        idCardUpdatedAt: true,
        idCardBackBytes: true,
        idCardBackContentType: true,
        idCardBackUpdatedAt: true,
      },
    });
    const bytes = side === 'back' ? row?.idCardBackBytes : row?.idCardBytes;
    const storedType = side === 'back' ? row?.idCardBackContentType : row?.idCardContentType;
    if (!bytes || !storedType) {
      throw new NotFoundException({
        code: 'ID_CARD_NOT_SET',
        message: `No ID card ${side} photo uploaded for this business`,
      });
    }
    res.setHeader('Content-Type', storedType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(200).send(Buffer.from(bytes));
  }

  @Delete(':id/id-card')
  @Permissions(PERMISSIONS.businessUpdate)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Delete the business ID card photo' })
  async remove(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Req() req: Request & { access: Access },
    @Query('side') sideRaw?: string,
  ) {
    const side = parseSide(sideRaw);
    await this.requireOwned(req.access, id, user.id);
    await this.prisma.business.update({
      where: { id },
      data:
        side === 'back'
          ? { idCardBackBytes: null, idCardBackContentType: null, idCardBackUpdatedAt: null }
          : { idCardBytes: null, idCardContentType: null, idCardUpdatedAt: null },
    });
    return { businessId: id, side, deleted: true };
  }

  /**
   * A national ID is the owner's own document, so having a right on the business
   * is not enough: the person running the shop for him holds business.read and
   * must not be able to pull it. Platform staff are the exception, because
   * approving a centre is what the document is for.
   */
  private async requireOwned(access: Access, id: string, userId: string) {
    const business = await this.prisma.business.findUnique({ where: { id }, select: { id: true, ownerUserId: true } });
    if (!business) throw new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'Unknown business' });
    this.access.assertBusiness(access, id);
    if (!access.isPlatform && business.ownerUserId !== userId) {
      throw new ForbiddenException({
        code: 'ID_CARD_OWNER_ONLY',
        message: 'Only the owner of this business can read or change its ID card',
        details: { required: ['business.owner'], missing: ['business.owner'] },
      });
    }
  }
}

/**
 * Which side of the card a request is about. No parameter means the front, so
 * every caller written before the back existed keeps working unchanged.
 */
function parseSide(raw: string | undefined): 'front' | 'back' {
  if (raw === undefined || raw === '') return 'front';
  const value = raw.toLowerCase();
  if (value === 'front' || value === 'back') return value;
  throw new BadRequestException({ code: 'ID_CARD_SIDE', message: 'side must be front or back' });
}

function detectImage(body: Buffer): string | null {
  if (body.length > 3 && body[0] === 0xff && body[1] === 0xd8) return 'image/jpeg';
  if (body.length > 8 && body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (body.length > 12 && body.subarray(0, 4).toString('ascii') === 'RIFF' && body.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}
