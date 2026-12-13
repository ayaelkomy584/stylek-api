import { Body, Controller, Delete, Get, Param, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { IsBoolean, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { NotFoundException } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { PERMISSIONS } from '../rbac/permissions';
import { AdsService, AD_IMAGE_MAX_BYTES } from './ads.service';

class CreateAdDto {
  @IsString() @Length(2, 120) titleAr!: string;
  @IsOptional() @IsString() @Length(0, 280) bodyAr?: string | null;
  @IsString() startsAt!: string;
  @IsString() endsAt!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(-1000) @Max(1000) sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsUUID() businessId?: string | null;
  @IsOptional() @IsUUID() branchId?: string | null;
}

class UpdateAdDto {
  @IsOptional() @IsString() @Length(2, 120) titleAr?: string;
  @IsOptional() @IsString() @Length(0, 280) bodyAr?: string | null;
  @IsOptional() @IsString() startsAt?: string;
  @IsOptional() @IsString() endsAt?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(-1000) @Max(1000) sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsUUID() businessId?: string | null;
  @IsOptional() @IsUUID() branchId?: string | null;
}

@ApiTags('ads')
@Controller()
export class AdsController {
  constructor(private readonly ads: AdsService) {}

  @Public()
  @Get('public/ads')
  @ApiOperation({
    summary: 'Ads to show when the app opens, no token needed',
    description:
      'Only ads that are on and inside their date range, ordered by sortOrder then newest. Ads pointing at a venue that is not publicly visible are left out.',
  })
  listPublic() {
    return this.ads.listPublic();
  }

  @Public()
  @Get('public/ads/:id/image')
  @ApiProduces('image/webp')
  @ApiOperation({ summary: 'The ad image, or 404 when the ad has none' })
  async image(@Param('id') id: string, @Req() req: Request, @Res() res: Response) {
    const image = await this.ads.readImage(id);
    if (!image) throw new NotFoundException({ code: 'AD_IMAGE_NOT_SET', message: 'This ad has no image' });
    const etag = `"${image.updatedAt.getTime().toString(16)}-${image.bytes.length.toString(16)}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'public, max-age=600');
    res.setHeader('Content-Type', image.contentType);
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
    res.end(image.bytes);
  }

  @Get('platform/ads')
  @Permissions(PERMISSIONS.platformRead)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Every ad with its state: running, scheduled, finished or off' })
  listAll() {
    return this.ads.listAll();
  }

  @Post('platform/ads')
  @Permissions(PERMISSIONS.platformManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Create an ad for a date range' })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateAdDto) {
    return this.ads.create(user.id, dto);
  }

  @Patch('platform/ads/:id')
  @Permissions(PERMISSIONS.platformManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Edit an ad, switch it off or on, or change its venue' })
  update(@CurrentUser() user: RequestUser, @Param('id') id: string, @Body() dto: UpdateAdDto) {
    return this.ads.update(user.id, id, dto);
  }

  @Delete('platform/ads/:id')
  @Permissions(PERMISSIONS.platformManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Delete an ad' })
  remove(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.ads.remove(user.id, id);
  }

  @Post('platform/ads/:id/image')
  @Permissions(PERMISSIONS.platformManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Upload or replace the ad image',
    description: `Raw image body (png, jpeg or webp), max 2 MB (${AD_IMAGE_MAX_BYTES} bytes). Stored as WebP, 1200px wide.`,
  })
  setImage(@CurrentUser() user: RequestUser, @Param('id') id: string, @Req() req: Request) {
    return this.ads.setImage(user.id, id, req.body as Buffer);
  }

  @Delete('platform/ads/:id/image')
  @Permissions(PERMISSIONS.platformManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Remove the ad image' })
  clearImage(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.ads.clearImage(user.id, id);
  }
}
