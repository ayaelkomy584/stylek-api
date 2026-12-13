import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { PERMISSIONS } from './permissions';
import type { Access } from '../../common/types/access.types';
import { RbacService } from './rbac.service';

class GrantRoleDto {
  @IsUUID()
  userId!: string;

  @IsString()
  roleCode!: string;

  @IsOptional()
  @IsUUID()
  businessId?: string;

  @IsOptional()
  @IsUUID()
  branchId?: string;
}

@ApiTags('rbac')
@ApiBearerAuth('access-token')
@Controller('rbac')
export class RbacController {
  constructor(private readonly rbac: RbacService) {}

  @Get('roles')
  @Permissions(PERMISSIONS.userRead)
  @ApiOperation({ summary: 'List roles with their permissions' })
  roles() {
    return this.rbac.listRoles();
  }

  @Get('permissions')
  @Permissions(PERMISSIONS.userRead)
  @ApiOperation({ summary: 'List the permission catalog' })
  permissions() {
    return this.rbac.listPermissions();
  }

  @Post('grants')
  @Permissions(PERMISSIONS.userManage)
  @ApiOperation({ summary: 'Grant a role to a user inside a business or branch scope' })
  grant(@CurrentUser() user: RequestUser, @Body() dto: GrantRoleDto, @Req() req: { access: Access }) {
    return this.rbac.grant(req.access, { actorId: user.id, ...dto });
  }
}
