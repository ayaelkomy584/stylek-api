import { BadRequestException, Controller, Delete, Get, NotFoundException, Param, Post, Req, Res } from '@nestjs/common';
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
  async upload(@CurrentUser() user: RequestUser, @Param('id') id: string, @Req() req: Request & { access: Access }) {
    await this.requireOwned(req.access, id);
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
    const updated = await this.prisma.business.update({
      where: { id },
      data: { idCardBytes: new Uint8Array(body), idCardContentType: contentType, idCardUpdatedAt: new Date() },
      select: { id: true, idCardUpdatedAt: true, idCardContentType: true },
    });
    return {
      businessId: updated.id,
      uploadedAt: updated.idCardUpdatedAt,
      contentType: updated.idCardContentType,
      bytes: body.length,
      actor: user.id,
    };
  }

  @Get(':id/id-card')
  @Permissions(PERMISSIONS.businessRead)
  @ApiBearerAuth('access-token')
  @ApiProduces('image/jpeg')
  @ApiOperation({ summary: 'Read the business ID card photo (owner or platform staff only)' })
  async serve(@Param('id') id: string, @Req() req: Request & { access: Access }, @Res() res: Response) {
    await this.requireOwned(req.access, id);
    const row = await this.prisma.business.findUnique({
      where: { id },
      select: { idCardBytes: true, idCardContentType: true, idCardUpdatedAt: true },
    });
    if (!row?.idCardBytes || !row.idCardContentType) {
      throw new NotFoundException({ code: 'ID_CARD_NOT_SET', message: 'No ID card photo uploaded for this business' });
    }
    res.setHeader('Content-Type', row.idCardContentType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(200).send(Buffer.from(row.idCardBytes));
  }

  @Delete(':id/id-card')
  @Permissions(PERMISSIONS.businessUpdate)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Delete the business ID card photo' })
  async remove(@Param('id') id: string, @Req() req: Request & { access: Access }) {
    await this.requireOwned(req.access, id);
    await this.prisma.business.update({
      where: { id },
      data: { idCardBytes: null, idCardContentType: null, idCardUpdatedAt: null },
    });
    return { businessId: id, deleted: true };
  }

  private async requireOwned(access: Access, id: string) {
    const business = await this.prisma.business.findUnique({ where: { id }, select: { id: true } });
    if (!business) throw new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'Unknown business' });
    this.access.assertBusiness(access, id);
  }
}

function detectImage(body: Buffer): string | null {
  if (body.length > 3 && body[0] === 0xff && body[1] === 0xd8) return 'image/jpeg';
  if (body.length > 8 && body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (body.length > 12 && body.subarray(0, 4).toString('ascii') === 'RIFF' && body.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}
