import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
} from 'class-validator';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PaginationQueryDto, page } from '../../common/dto/pagination.dto';
import type { Access } from '../../common/types/access.types';
import { PERMISSIONS } from '../rbac/permissions';
import { CatalogService } from './catalog.service';

class CreateCategoryDto {
  @IsString()
  @Length(2, 40)
  code!: string;

  @IsString()
  @Length(2, 120)
  nameAr!: string;

  @IsOptional()
  @IsUUID()
  parentId?: string;
}

class CreateServiceDto {
  @IsString()
  @Length(2, 160)
  nameAr!: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsString()
  descriptionAr?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  priceEgp?: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  durationMinutes!: number;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsIn(['none', 'fixed', 'percent'])
  depositType?: 'none' | 'fixed' | 'percent';

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  depositValue?: number;
}

class UpdateServiceDto {
  @IsOptional()
  @IsString()
  @Length(2, 160)
  nameAr?: string;

  @IsOptional()
  @IsString()
  descriptionAr?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  priceEgp?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  durationMinutes?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsIn(['none', 'fixed', 'percent'])
  depositType?: 'none' | 'fixed' | 'percent';

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  depositValue?: number;
}

@ApiTags('catalog')
@ApiBearerAuth('access-token')
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('categories')
  @ApiOperation({ summary: 'Active service categories' })
  categories() {
    return this.catalog.categories();
  }

  @Post('categories')
  @Permissions(PERMISSIONS.platformManage)
  @ApiOperation({ summary: 'Create a category (platform staff)' })
  createCategory(@CurrentUser() user: RequestUser, @Body() dto: CreateCategoryDto, @Req() req: { access: Access }) {
    return this.catalog.createCategory(user.id, req.access, dto);
  }

  @Get('branches/:branchId/services')
  @Permissions(PERMISSIONS.serviceRead)
  @ApiOperation({ summary: 'Services and prices of one branch' })
  async list(
    @Param('branchId') branchId: string,
    @Query() q: PaginationQueryDto,
    @Req() req: { access: Access },
  ) {
    const { data, total } = await this.catalog.listServices(req.access, branchId, {
      limit: q.limit ?? 20,
      offset: q.offset ?? 0,
    });
    return page(data, total, q);
  }

  @Post('branches/:branchId/services')
  @Permissions(PERMISSIONS.serviceWrite)
  @ApiOperation({ summary: 'Add a service to a branch' })
  create(
    @CurrentUser() user: RequestUser,
    @Param('branchId') branchId: string,
    @Body() dto: CreateServiceDto,
    @Req() req: { access: Access },
  ) {
    return this.catalog.createService(user.id, req.access, branchId, dto);
  }

  @Patch('services/:serviceId')
  @Permissions(PERMISSIONS.serviceWrite)
  @ApiOperation({ summary: 'Update a service' })
  update(
    @CurrentUser() user: RequestUser,
    @Param('serviceId') serviceId: string,
    @Body() dto: UpdateServiceDto,
    @Req() req: { access: Access },
  ) {
    return this.catalog.updateService(user.id, req.access, serviceId, dto);
  }

  @Delete('services/:serviceId')
  @Permissions(PERMISSIONS.serviceWrite)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Remove a service (soft delete)',
    description: 'The row stays so past bookings keep their snapshot. Refused with SERVICE_HAS_FUTURE_BOOKINGS when bookings are still to come.',
  })
  removeService(@CurrentUser() user: RequestUser, @Param('serviceId') serviceId: string, @Req() req: { access: Access }) {
    return this.catalog.deleteService(user.id, req.access, serviceId);
  }
}
