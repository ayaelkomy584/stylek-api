import { Controller, Delete, Get, NotFoundException, Param, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { UserAvatarService } from './user-avatar.service';

@ApiTags('users')
@Controller('users')
export class UserAvatarController {
  constructor(private readonly avatars: UserAvatarService) {}

  @Post('me/avatar')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Upload or replace my profile photo (max 2 MB, stored as 512x512 WebP in the database)' })
  upload(@CurrentUser() user: RequestUser, @Req() req: Request) {
    return this.avatars.set(user.id, req.body as Buffer);
  }

  @Delete('me/avatar')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Remove my profile photo' })
  remove(@CurrentUser() user: RequestUser) {
    return this.avatars.clear(user.id);
  }

  @Public()
  @Get(':id/avatar')
  @ApiProduces('image/webp')
  @ApiOperation({ summary: 'Public profile photo with ETag; 404 when the account has none' })
  async serve(@Param('id') id: string, @Req() req: Request, @Res() res: Response) {
    const avatar = await this.avatars.read(id);
    if (!avatar) {
      throw new NotFoundException({ code: 'AVATAR_NOT_SET', message: 'This account has no photo' });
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
}
