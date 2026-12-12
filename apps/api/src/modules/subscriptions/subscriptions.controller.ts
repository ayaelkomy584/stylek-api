import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { Access } from '../../common/types/access.types';
import { PERMISSIONS } from '../rbac/permissions';
import { SubscriptionsService } from './subscriptions.service';

class AssignSubscriptionDto {
  @IsString()
  planCode!: string;
}

@ApiTags('subscriptions')
@ApiBearerAuth('access-token')
@Controller()
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get('subscription-plans')
  @ApiOperation({ summary: 'Active subscription plans and launch prices' })
  plans() {
    return this.subscriptions.plans();
  }

  @Get('branches/:branchId/subscription')
  @Permissions(PERMISSIONS.subscriptionRead)
  @ApiOperation({ summary: 'Current subscription of a branch' })
  forBranch(@Param('branchId') branchId: string, @Req() req: { access: Access }) {
    return this.subscriptions.forBranch(req.access, branchId);
  }

  @Post('platform/branches/:branchId/subscription')
  @Permissions(PERMISSIONS.subscriptionManage)
  @ApiOperation({ summary: 'Assign a plan to a branch (platform staff only)' })
  assign(
    @CurrentUser() user: RequestUser,
    @Param('branchId') branchId: string,
    @Body() dto: AssignSubscriptionDto,
    @Req() req: { access: Access },
  ) {
    return this.subscriptions.assign(user.id, req.access, branchId, dto.planCode);
  }
}
