import { BadRequestException, Controller, Delete, Get, NotFoundException, Param, Post, Put, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { PERMISSIONS } from '../rbac/permissions';
import type { Access } from '../../common/types/access.types';
import { PHOTO_MAX_BYTES, PHOTO_MAX_COUNT, PhotosService } from './photos.service';

@ApiTags('businesses')
@Controller('businesses')
export class PhotosController {
  constructor(
    private readonly photos: PhotosService,
    private readonly access: AccessService,
    private readonly prisma: PrismaService,
  ) {}

  @Get(':id/photos')
  @Permissions(PERMISSIONS.businessUpdate)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'The shop photos of a business, in slot order' })
  async list(@Req() req: Request & { access: Access }, @Param('id') id: string) {
    await this.requireBusiness(req.access, id);
    return { data: await this.photos.list(id), maxPhotos: PHOTO_MAX_COUNT, maxBytes: PHOTO_MAX_BYTES };
  }

  @Post(':id/photos')
  @Permissions(PERMISSIONS.businessUpdate)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Add a shop photo',
    description: `Raw image body (any format sharp can read), max 4 MB (${PHOTO_MAX_BYTES} bytes). Stored as WebP, long edge 1600. Up to ${PHOTO_MAX_COUNT} photos per business.`,
  })
  async add(@CurrentUser() user: RequestUser, @Param('id') id: string, @Req() req: Request & { access: Access }) {
    await this.requireBusiness(req.access, id);
    return this.photos.add(user.id, id, req.body as Buffer);
  }

  @Put(':id/photos/:photoId')
  @Permissions(PERMISSIONS.businessUpdate)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Replace a shop photo, keeping its slot' })
  async replace(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Param('photoId') photoId: string,
    @Req() req: Request & { access: Access },
  ) {
    await this.requireBusiness(req.access, id);
    return this.photos.replace(user.id, id, photoId, req.body as Buffer);
  }

  @Delete(':id/photos/:photoId')
  @Permissions(PERMISSIONS.businessUpdate)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Remove a shop photo' })
  async remove(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Param('photoId') photoId: string,
    @Req() req: Request & { access: Access },
  ) {
    await this.requireBusiness(req.access, id);
    return this.photos.remove(user.id, id, photoId);
  }

  @Public()
  @Get(':id/photos/:photoId')
  @ApiProduces('image/webp')
  @ApiOperation({ summary: 'Public shop photo with ETag; 404 when it is gone' })
  async serve(@Param('id') id: string, @Param('photoId') photoId: string, @Req() req: Request, @Res() res: Response) {
    const photo = await this.photos.read(id, photoId);
    if (!photo) throw new NotFoundException({ code: 'PHOTO_NOT_FOUND', message: 'Unknown photo' });
    const etag = `"${photo.updatedAt.getTime().toString(16)}-${photo.bytes.length.toString(16)}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Content-Type', photo.contentType);
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
    res.status(200).send(photo.bytes);
  }

  private async requireBusiness(access: Access, id: string) {
    const business = await this.prisma.business.findUnique({ where: { id }, select: { id: true } });
    if (!business) throw new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'Unknown business' });
    this.access.assertBusiness(access, id);
  }
}
