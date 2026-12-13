import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BranchStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PaginationQueryDto, page } from '../../common/dto/pagination.dto';
import type { Access } from '../../common/types/access.types';
import { PERMISSIONS } from '../rbac/permissions';
import { BranchesService } from './branches.service';
import { HolidaysService } from './holidays.service';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

class CreateBranchDto {
  @IsString()
  @Length(2, 160)
  nameAr!: string;

  @IsString()
  @Length(7, 20)
  phone!: string;

  @IsString()
  @Length(2, 80)
  governorate!: string;

  @IsString()
  @Length(2, 80)
  city!: string;

  @IsOptional()
  @IsString()
  @Length(2, 120)
  area?: string;

  @IsString()
  @Length(5, 255)
  addressLine!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;
}

class UpdateBranchDto {
  @IsOptional()
  @IsString()
  @Length(2, 160)
  nameAr?: string;

  @IsOptional()
  @IsString()
  @Length(7, 20)
  phone?: string;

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

  @IsOptional()
  @IsString()
  @Length(5, 255)
  addressLine?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  lat?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  lng?: number;

  @IsOptional()
  @IsBoolean()
  acceptingBookings?: boolean;

  @IsOptional()
  @IsEnum(BranchStatus)
  status?: BranchStatus;

  /**
   * Hours before the appointment when the customer may no longer cancel.
   * Empty (null or '') means no limit: the customer can cancel at any moment.
   */
  @IsOptional()
  @Transform(({ value }) => (value === '' || value === null ? null : Number(value)))
  @IsInt()
  @Min(0)
  @Max(168)
  freeCancelHours?: number | null;
}

class WorkingHourDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @Matches(TIME)
  opensAt!: string;

  @Matches(TIME)
  closesAt!: string;

  @IsOptional()
  @IsBoolean()
  isClosed?: boolean;
}

class SetWorkingHoursDto {
  @IsArray()
  @ArrayMaxSize(21)
  @ValidateNested({ each: true })
  @Type(() => WorkingHourDto)
  hours!: WorkingHourDto[];
}

class AddHolidayDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @IsOptional()
  @IsString()
  @Length(2, 160)
  reason?: string;
}

class BranchesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  city?: string;
}

@ApiTags('branches')
@ApiBearerAuth('access-token')
@Controller()
export class BranchesController {
  constructor(private readonly branches: BranchesService, private readonly holidays: HolidaysService) {}

  @Post('businesses/:businessId/branches')
  @Permissions(PERMISSIONS.branchCreate)
  @ApiOperation({ summary: 'Add a branch to a business' })
  create(
    @CurrentUser() user: RequestUser,
    @Param('businessId') businessId: string,
    @Body() dto: CreateBranchDto,
    @Req() req: { access: Access },
  ) {
    return this.branches.create(user.id, req.access, businessId, dto);
  }

  @Get('businesses/:businessId/branches')
  @Permissions(PERMISSIONS.branchRead)
  @ApiOperation({ summary: 'Branches of one business' })
  async listForBusiness(
    @Param('businessId') businessId: string,
    @Query() q: PaginationQueryDto,
    @Req() req: { access: Access },
  ) {
    const { data, total } = await this.branches.listForBusiness(req.access, businessId, {
      limit: q.limit ?? 20,
      offset: q.offset ?? 0,
    });
    return page(data, total, q);
  }

  @Get('branches')
  @Permissions(PERMISSIONS.branchRead)
  @ApiOperation({ summary: 'Every branch this account may see, across its scopes' })
  async list(@Query() q: BranchesQueryDto, @Req() req: { access: Access }) {
    const { data, total } = await this.branches.listAccessible(req.access, {
      city: q.city,
      limit: q.limit ?? 20,
      offset: q.offset ?? 0,
    });
    return page(data, total, q);
  }

  @Get('branches/:branchId')
  @Permissions(PERMISSIONS.branchRead)
  @ApiOperation({ summary: 'One branch with hours and categories' })
  get(@Param('branchId') branchId: string, @Req() req: { access: Access }) {
    return this.branches.get(req.access, branchId);
  }

  @Patch('branches/:branchId')
  @Permissions(PERMISSIONS.branchUpdate)
  @ApiOperation({ summary: 'Update branch details, status or booking switch' })
  update(
    @CurrentUser() user: RequestUser,
    @Param('branchId') branchId: string,
    @Body() dto: UpdateBranchDto,
    @Req() req: { access: Access },
  ) {
    return this.branches.update(user.id, req.access, branchId, dto);
  }

  @Get('branches/:branchId/holidays')
  @Permissions(PERMISSIONS.branchRead)
  @ApiOperation({ summary: 'Upcoming holidays of a branch' })
  listHolidays(@Param('branchId') branchId: string, @Req() req: { access: Access }) {
    return this.holidays.list(req.access, branchId);
  }

  @Post('branches/:branchId/holidays')
  @Permissions(PERMISSIONS.branchUpdate)
  @ApiOperation({ summary: 'Close a branch on one day' })
  addHoliday(
    @CurrentUser() user: RequestUser,
    @Param('branchId') branchId: string,
    @Body() dto: AddHolidayDto,
    @Req() req: { access: Access },
  ) {
    return this.holidays.add(user.id, req.access, branchId, dto);
  }

  @Delete('branches/:branchId/holidays/:holidayId')
  @Permissions(PERMISSIONS.branchUpdate)
  @ApiOperation({ summary: 'Reopen a day that was marked as a holiday' })
  removeHoliday(
    @CurrentUser() user: RequestUser,
    @Param('branchId') branchId: string,
    @Param('holidayId') holidayId: string,
    @Req() req: { access: Access },
  ) {
    return this.holidays.remove(user.id, req.access, branchId, holidayId);
  }

  @Put('branches/:branchId/working-hours')
  @Permissions(PERMISSIONS.branchUpdate)
  @ApiOperation({ summary: 'Replace the weekly working hours of a branch' })
  setHours(
    @CurrentUser() user: RequestUser,
    @Param('branchId') branchId: string,
    @Body() dto: SetWorkingHoursDto,
    @Req() req: { access: Access },
  ) {
    return this.branches.setWorkingHours(user.id, req.access, branchId, dto.hours);
  }

  @Delete('branches/:branchId')
  @Permissions(PERMISSIONS.branchUpdate)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Remove a branch (soft delete)',
    description: 'The row stays so past bookings keep reading. Refused with BRANCH_HAS_FUTURE_BOOKINGS when bookings are still to come.',
  })
  remove(@CurrentUser() user: RequestUser, @Param('branchId') branchId: string, @Req() req: { access: Access }) {
    return this.branches.deleteBranch(user.id, req.access, branchId);
  }
}
