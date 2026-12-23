import { Body, Controller, Get, Headers, NotFoundException, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, Length, MinLength, Min } from 'class-validator';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { jobTokenAccepted } from '../../common/job-token';
import { recordJobRun } from '../../common/job-run';
import { PrismaService } from '../../common/prisma/prisma.service';
import { warmUpDatabase } from '../../common/prisma/connection-error';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import type { Access } from '../../common/types/access.types';
import { PERMISSIONS } from '../rbac/permissions';
import { SubscriptionsService } from './subscriptions.service';
import { AppointmentReminderService } from '../notifications/push/appointment-reminder.service';

class AssignSubscriptionDto {
  @IsString()
  planCode!: string;
}

class ActivateBusinessSubscriptionDto {
  @IsString()
  planCode!: string;

  @IsIn(['bank_transfer', 'wallet', 'cash', 'other'])
  paymentRoute!: 'bank_transfer' | 'wallet' | 'cash' | 'other';

  @IsString()
  @Length(3, 120)
  paymentReference!: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  note?: string;
}

class UpdatePlanDto {
  @IsOptional()
  @IsString()
  @Length(2, 80)
  nameAr?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  priceEgp?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  launchPriceEgp?: number | null;

  /** YYYY-MM-DD, or null for "no end yet". The launch price stops applying after this day. */
  @IsOptional()
  @IsString()
  launchEndsAt?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/**
 * The reminder scans. Any scheduler can call them with the token derived from
 * JWT_SECRET for that scan; nothing else can. They are idempotent, so calling
 * one twice sends nothing twice.
 */
@ApiTags('subscriptions')
@Controller('internal/jobs')
export class SubscriptionJobsController {
  constructor(
    private readonly subscriptions: SubscriptionsService,
    private readonly appointmentReminders: AppointmentReminderService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Post('subscription-reminders')
  @ApiOperation({ summary: 'Send every subscription reminder that is due' })
  async run(@Headers('x-jobs-token') token: string) {
    if (!jobTokenAccepted(token, 'subscription-reminders')) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found' });
    }
    await warmUpDatabase(this.prisma, 'subscription-reminders');
    const counts = await this.subscriptions.runReminders();
    await recordJobRun(this.prisma, 'subscription-reminders', counts);
    return counts;
  }

  @Public()
  @Post('appointment-reminders')
  @ApiOperation({ summary: 'Push the reminders for appointments coming up' })
  async runAppointments(@Headers('x-jobs-token') token: string) {
    if (!jobTokenAccepted(token, 'appointment-reminders')) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found' });
    }
    await warmUpDatabase(this.prisma, 'appointment-reminders');
    const counts = await this.appointmentReminders.run();
    await recordJobRun(this.prisma, 'appointment-reminders', counts);
    return counts;
  }
}

@ApiTags('subscriptions')
@ApiBearerAuth('access-token')
@Controller()
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Public()
  @Get('subscription-plans')
  @ApiOperation({ summary: 'Active plans with price, monthly equivalent and best-value flag' })
  plans() {
    return this.subscriptions.plans();
  }

  @Get('businesses/:businessId/subscription')
  @Permissions(PERMISSIONS.subscriptionRead)
  @ApiOperation({ summary: 'Current subscription of a business: trial, active or expired, with days left' })
  forBusiness(@Param('businessId') businessId: string, @Req() req: { access: Access }) {
    return this.subscriptions.forBusiness(req.access, businessId);
  }

  @Post('platform/businesses/:businessId/subscription/activate')
  @Permissions(PERMISSIONS.subscriptionManage)
  @ApiOperation({
    summary: 'Activate a business after a bank or wallet transfer (platform staff only)',
    description: 'Records the route and the transfer reference. It does not move money and never sees a card.',
  })
  activateBusiness(
    @CurrentUser() user: RequestUser,
    @Param('businessId') businessId: string,
    @Body() dto: ActivateBusinessSubscriptionDto,
    @Req() req: { access: Access },
  ) {
    return this.subscriptions.activateBusiness(user.id, req.access, businessId, dto);
  }

  @Patch('platform/subscription-plans/:code')
  @Permissions(PERMISSIONS.subscriptionManage)
  @ApiOperation({
    summary: 'Change a plan price or name (platform staff only)',
    description: 'Plans are rows, not constants: a price change takes effect without a deploy and reseeding never overwrites it.',
  })
  updatePlan(
    @CurrentUser() user: RequestUser,
    @Param('code') code: string,
    @Body() dto: UpdatePlanDto,
    @Req() req: { access: Access },
  ) {
    return this.subscriptions.updatePlan(user.id, req.access, code, dto);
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
