import { Controller, Delete, Get, Param, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { PERMISSIONS } from '../rbac/permissions';
import type { Access } from '../../common/types/access.types';
import { NotFoundException } from '@nestjs/common';
import { AVATAR_MAX_BYTES, AvatarService } from './avatar.service';

@ApiTags('businesses')
@Controller('businesses')
export class AvatarController {
  constructor(
    private readonly avatars: AvatarService,
    private readonly access: AccessService,
    private readonly prisma: PrismaService,
  ) {}

  @Post(':id/avatar')
  @Permissions(PERMISSIONS.businessUpdate)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Upload or replace the business avatar',
    description: `Raw image body (png, jpeg or webp), max 2 MB (${AVATAR_MAX_BYTES} bytes). Stored as 512x512 WebP in the database.`,
  })
  async upload(@CurrentUser() user: RequestUser, @Param('id') id: string, @Req() req: Request & { access: Access }) {
    await this.requireBusiness(req.access, id);
    return this.avatars.set(user.id, id, req.body as Buffer);
  }

  @Delete(':id/avatar')
  @Permissions(PERMISSIONS.businessUpdate)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Remove the business avatar' })
  async remove(@CurrentUser() user: RequestUser, @Param('id') id: string, @Req() req: Request & { access: Access }) {
    await this.requireBusiness(req.access, id);
    return this.avatars.clear(user.id, id);
  }

  @Public()
  @Get(':id/avatar')
  @ApiProduces('image/webp')
  @ApiOperation({ summary: 'Public avatar image with ETag; 404 when the business has none' })
  async serve(@Param('id') id: string, @Req() req: Request, @Res() res: Response) {
    const avatar = await this.avatars.read(id);
    if (!avatar) {
      throw new NotFoundException({ code: 'AVATAR_NOT_SET', message: 'This business has no avatar' });
    }
    const etag = `"${avatar.updatedAt.getTime().toString(16)}-${avatar.bytes.length.toString(16)}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Content-Type', avatar.contentType);
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
    res.status(200).send(avatar.bytes);
  }

  private async requireBusiness(access: Access, id: string) {
    const business = await this.prisma.business.findUnique({ where: { id }, select: { id: true } });
    if (!business) throw new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'Unknown business' });
    this.access.assertBusiness(access, id);
  }
}
