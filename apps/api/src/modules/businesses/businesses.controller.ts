import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Query, Req, Delete} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BusinessStatus } from '@prisma/client';
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Matches, Max, Min, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { AnyPermissions, Permissions } from '../../common/decorators/permissions.decorator';
import { PaginationQueryDto, page } from '../../common/dto/pagination.dto';
import type { Access } from '../../common/types/access.types';
import { PERMISSIONS } from '../rbac/permissions';
import { BusinessesService } from './businesses.service';
import { InviteService } from './invite.service';

class SignupWorkingHourDto {
  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  opensAt!: string;

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  closesAt!: string;

  @IsOptional()
  @IsBoolean()
  isClosed?: boolean;
}

class SignupBranchDto {
  @IsString()
  @Length(2, 160)
  nameAr!: string;

  @IsString()
  @Length(7, 20)
  phone!: string;

  @IsOptional()
  @IsString()
  @Length(2, 80)
  governorate?: string;

  @IsOptional()
  @IsString()
  @Length(2, 80)
  city?: string;

  @IsOptional()
  @IsString()
  @Length(2, 120)
  area?: string;

  @IsString()
  @Length(5, 255)
  addressLine!: string;

  @IsOptional()
  @IsNumber()
  lat?: number;

  @IsOptional()
  @IsNumber()
  lng?: number;

  /** Seven entries, one per weekday, when the app already knows the hours. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => SignupWorkingHourDto)
  workingHours?: SignupWorkingHourDto[];
}

class SocialsDto {
  @IsOptional()
  @IsString()
  @Length(0, 300)
  facebook?: string | null;

  @IsOptional()
  @IsString()
  @Length(0, 300)
  instagram?: string | null;

  @IsOptional()
  @IsString()
  @Length(0, 300)
  tiktok?: string | null;

  /** A phone number rather than a link: digits, spaces, plus and dashes. */
  @IsOptional()
  @IsString()
  @Length(0, 300)
  @Matches(/^[0-9+\-\s]*$/)
  whatsapp?: string | null;
}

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

  /** Shown as icons on the business profile. Each field is optional and trimmed. */
  @IsOptional()
  @ValidateNested()
  @Type(() => SocialsDto)
  socials?: SocialsDto;

  /** Branches can come with the business, so a signup is one call and never half done. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => SignupBranchDto)
  branches?: SignupBranchDto[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(500)
  staffCount?: number;

  /// The categories the business works in, by code. A centre can work in more
  /// than one, so this is the whole set and the server replaces what it holds.
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Length(2, 40, { each: true })
  categoryCodes?: string[];
}

class DeleteBusinessDto {
  /** The business name, typed back exactly. Destructive, so a slip must not do it. */
  @IsString()
  @Length(2, 160)
  confirmName!: string;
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

  /// The categories the business works in, by code. Sending it replaces the set.
  /// No cap: the catalog itself is the limit, and each code is checked against it.
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Length(2, 40, { each: true })
  categoryCodes?: string[];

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

  @IsOptional()
  @ValidateNested()
  @Type(() => SocialsDto)
  socials?: SocialsDto;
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

  /// Category code. Returns every business that holds it, not only one branch.
  @IsOptional()
  @IsString()
  category?: string;
}

@ApiTags('businesses')
@ApiBearerAuth('access-token')
@Controller()
export class BusinessesController {
  constructor(private readonly businesses: BusinessesService, private readonly invite: InviteService) {}

  @Get('businesses/me/invite')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'My centre\'s invite code, and how many customers it has brought' })
  async myInvite(@CurrentUser() user: RequestUser) {
    const business = await this.businesses.ownedBy(user.id);
    return this.invite.progress(business.id);
  }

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
      category: q.category,
      limit: q.limit ?? 20,
      offset: q.offset ?? 0,
    });
    return page(data, total, q);
  }

  @Get('businesses/:id')
  // A branch employee reaches this read through branch.read; the service then
  // narrows the branch list to the branches he is assigned to.
  @AnyPermissions(PERMISSIONS.businessRead, PERMISSIONS.branchRead)
  @ApiOperation({ summary: 'One business with the branches this account may see' })
  get(@Param('id') id: string, @Req() req: { access: Access }) {
    return this.businesses.get(req.access, id);
  }

  @Patch('businesses/:id')
  @Permissions(PERMISSIONS.businessUpdate)
  @ApiOperation({ summary: 'Update business profile fields' })
  update(@CurrentUser() user: RequestUser, @Param('id') id: string, @Body() dto: UpdateBusinessDto, @Req() req: { access: Access }) {
    return this.businesses.update(user.id, req.access, id, dto);
  }

  @Delete('businesses/:id')
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Close a business for good: its owner deletes it, with everything under it',
    description:
      'Requires the owner session and the business name sent back exactly. Removes its branches, services, working hours, holidays, staff, bookings, queue, photos and subscriptions.',
  })
  remove(@CurrentUser() user: RequestUser, @Param('id') id: string, @Body() dto: DeleteBusinessDto, @Req() req: { access: Access }) {
    return this.businesses.remove(user.id, req.access, id, dto);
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
