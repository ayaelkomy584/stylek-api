import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BusinessStatus } from '@prisma/client';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, Length, Max, Min, MinLength } from 'class-validator';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PaginationQueryDto, page } from '../../common/dto/pagination.dto';
import type { Access } from '../../common/types/access.types';
import { PERMISSIONS } from '../rbac/permissions';
import { BusinessesService } from './businesses.service';

class CreateBusinessDto {
  @IsString()
  @Length(2, 160)
  nameAr!: string;

  @IsString()
  @Length(7, 20)
  phone!: string;

  @IsOptional()
  @IsIn(['barber', 'women_salon', 'makeup_artist', 'care_beauty'])
  activityType?: 'barber' | 'women_salon' | 'makeup_artist' | 'care_beauty';

  @IsOptional()
  @IsString()
  @Length(2, 120)
  ownerName?: string;

  @IsOptional()
  @IsString()
  @Length(7, 20)
  ownerPhone?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(500)
  staffCount?: number;
}

class UpdateBusinessDto {
  @IsOptional()
  @IsString()
  @Length(2, 160)
  nameAr?: string;

  @IsOptional()
  @IsString()
  @Length(7, 20)
  phone?: string;

  @IsOptional()
  @IsIn(['barber', 'women_salon', 'makeup_artist', 'care_beauty'])
  activityType?: 'barber' | 'women_salon' | 'makeup_artist' | 'care_beauty';

  @IsOptional()
  @IsString()
  @Length(2, 120)
  ownerName?: string;

  @IsOptional()
  @IsString()
  @Length(7, 20)
  ownerPhone?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(500)
  staffCount?: number;

}

class ReviewBusinessDto {
  @IsIn(['approved', 'rejected', 'needs_info'])
  decision!: 'approved' | 'rejected' | 'needs_info';

  @IsOptional()
  @IsString()
  @MinLength(3)
  reason?: string;
}

class BusinessesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(BusinessStatus)
  status?: BusinessStatus;
}

@ApiTags('businesses')
@ApiBearerAuth('access-token')
@Controller()
export class BusinessesController {
  constructor(private readonly businesses: BusinessesService) {}

  @Post('businesses')
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Register a business. It starts in pending_review on a 14-day trial and the caller becomes its owner.',
    description:
      'Open to any signed-in account, because a new business account has no role yet: ownership is what grants it. Capped at 3 businesses per owner.',
  })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateBusinessDto, @Req() req: { access: Access }) {
    // A business always belongs to the person who runs it. Platform staff may
    // approve a business, never manufacture one on someone else's behalf.
    if (req.access.isPlatform) {
      throw new ForbiddenException({
        code: 'PLATFORM_CANNOT_CREATE_BUSINESS',
        message: 'A business is created by its owner, not by platform staff',
      });
    }
    return this.businesses.create(user.id, dto);
  }

  @Get('businesses')
  @Permissions(PERMISSIONS.businessRead)
  @ApiOperation({ summary: 'List the businesses this account may see' })
  async list(@Query() q: BusinessesQueryDto, @Req() req: { access: Access }) {
    const { data, total } = await this.businesses.list(req.access, {
      search: q.search,
      status: q.status,
      limit: q.limit ?? 20,
      offset: q.offset ?? 0,
    });
    return page(data, total, q);
  }

  @Get('businesses/:id')
  @Permissions(PERMISSIONS.businessRead)
  @ApiOperation({ summary: 'One business with its branches' })
  get(@Param('id') id: string, @Req() req: { access: Access }) {
    return this.businesses.get(req.access, id);
  }

  @Patch('businesses/:id')
  @Permissions(PERMISSIONS.businessUpdate)
  @ApiOperation({ summary: 'Update business profile fields' })
  update(@CurrentUser() user: RequestUser, @Param('id') id: string, @Body() dto: UpdateBusinessDto, @Req() req: { access: Access }) {
    return this.businesses.update(user.id, req.access, id, dto);
  }

  @Post('businesses/:id/submit')
  @Permissions(PERMISSIONS.businessUpdate)
  @ApiOperation({ summary: 'Submit the business for platform review' })
  submit(@CurrentUser() user: RequestUser, @Param('id') id: string, @Req() req: { access: Access }) {
    return this.businesses.submit(user.id, req.access, id);
  }

  @Post('platform/businesses/:id/review')
  @Permissions(PERMISSIONS.businessReview)
  @ApiOperation({ summary: 'Platform decision on a business: approved, rejected or needs_info' })
  review(@CurrentUser() user: RequestUser, @Param('id') id: string, @Body() dto: ReviewBusinessDto, @Req() req: { access: Access }) {
    return this.businesses.review(user.id, req.access, id, dto);
  }
}
