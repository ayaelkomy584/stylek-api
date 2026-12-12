import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Length, MinLength } from 'class-validator';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { Access } from '../../common/types/access.types';
import { PERMISSIONS } from '../rbac/permissions';
import { StaffService } from './staff.service';

class GrantStaffDto {
  @IsOptional()
  @IsString()
  @MinLength(7)
  phone?: string;

  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsString()
  @Length(3, 40)
  roleCode!: string;

  @IsOptional()
  @IsUUID()
  branchId?: string;
}

class StaffQueryDto {
  @IsOptional()
  @IsUUID()
  branchId?: string;
}

@ApiTags('staff')
@ApiBearerAuth('access-token')
@Controller('businesses/:businessId/staff')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get()
  @Permissions(PERMISSIONS.branchRead)
  @ApiOperation({ summary: 'Managers and employees of a business, optionally for one branch' })
  list(@Param('businessId') businessId: string, @Query() q: StaffQueryDto, @Req() req: { access: Access }) {
    return this.staff.list(req.access, businessId, q.branchId);
  }

  @Post()
  @Permissions(PERMISSIONS.userManage)
  @ApiOperation({
    summary: 'Give a person a staff role in this business or one branch',
    description:
      'Only the owner or a delegated manager may do this. A branch manager cannot. Nobody can grant a role carrying permissions they do not hold.',
  })
  grant(
    @CurrentUser() user: RequestUser,
    @Param('businessId') businessId: string,
    @Body() dto: GrantStaffDto,
    @Req() req: { access: Access },
  ) {
    return this.staff.grant(user.id, req.access, businessId, dto);
  }

  @Delete(':grantId')
  @Permissions(PERMISSIONS.userManage)
  @ApiOperation({ summary: 'Remove a staff assignment. The account itself stays.' })
  revoke(
    @CurrentUser() user: RequestUser,
    @Param('businessId', ParseUUIDPipe) businessId: string,
    @Param('grantId', ParseUUIDPipe) grantId: string,
    @Req() req: { access: Access },
  ) {
    return this.staff.revoke(user.id, req.access, businessId, grantId);
  }
}
