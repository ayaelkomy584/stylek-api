import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BookingStatus } from '@prisma/client';
import { IsBoolean, IsEnum, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import type { Access } from '../../common/types/access.types';
import { PERMISSIONS } from '../rbac/permissions';
import { AvailabilityService } from './availability.service';
import { BookingsService } from './bookings.service';
import { PaymentDetailsService } from './payment-details.service';

class AvailabilityQueryDto {
  @IsUUID() serviceId!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsOptional() @IsUUID() employeeId?: string;
  /** Minutes of notice required, so a page can hide what it would refuse. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1440) leadMinutes?: number;
}

class CreateAppointmentDto {
  @IsUUID() branchId!: string;
  @IsUUID() serviceId!: string;
  @IsISO8601() startsAt!: string;
  @IsOptional() @IsUUID() employeeId?: string;
  @IsOptional() @IsString() @Length(6, 80) idempotencyKey?: string;
  @IsOptional() @IsString() @Length(0, 500) notes?: string;
}

class CreateQueueDto {
  @IsUUID() branchId!: string;
  @IsUUID() serviceId!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsOptional() @IsUUID() employeeId?: string;
  @IsOptional() @IsString() @Length(0, 500) notes?: string;
}

class ReasonDto {
  @IsOptional() @IsString() @Length(0, 300) reason?: string;
}

class AssignDto {
  @IsUUID() employeeId!: string;
}

class WalkInDto {
  @IsUUID() serviceId!: string;
  @IsOptional() @IsUUID() employeeId?: string;
  @IsOptional() @IsString() @Length(0, 120) name?: string;
}

class PaymentDetailDto {
  @IsIn(['vodafone_cash', 'instapay', 'bank_transfer', 'other']) channel!: 'vodafone_cash' | 'instapay' | 'bank_transfer' | 'other';
  @IsString() @Length(2, 80) label!: string;
  @IsString() @Length(3, 120) accountValue!: string;
  @IsOptional() @IsString() @Length(0, 120) holderName?: string;
  @IsOptional() @IsString() @Length(0, 300) instructions?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}

class UpdatePaymentDetailDto {
  @IsOptional() @IsIn(['vodafone_cash', 'instapay', 'bank_transfer', 'other']) channel?: 'vodafone_cash' | 'instapay' | 'bank_transfer' | 'other';
  @IsOptional() @IsString() @Length(2, 80) label?: string;
  @IsOptional() @IsString() @Length(3, 120) accountValue?: string;
  @IsOptional() @IsString() @Length(0, 120) holderName?: string | null;
  @IsOptional() @IsString() @Length(0, 300) instructions?: string | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}

class BranchBookingsQueryDto {
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) date?: string;
  /** Range reporting: first day and last day, inclusive, in the branch's calendar. */
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @IsOptional() @IsEnum(BookingStatus) status?: BookingStatus;
  /**
   * 'appointment' counts a booking on the day it is scheduled for. The default
   * also counts the day it came in, which is what the shop's list wants.
   */
  @IsOptional() @IsIn(['appointment', 'any']) scope?: 'appointment' | 'any';
}

@ApiTags('bookings')
@Controller()
export class BookingsController {
  constructor(
    private readonly bookings: BookingsService,
    private readonly availability: AvailabilityService,
    private readonly paymentDetails: PaymentDetailsService,
  ) {}

  @Public()
  @Get('public/branches/:branchId/availability')
  @ApiOperation({ summary: 'Free times for a service on a date, from working hours, holidays and existing bookings' })
  slots(@Param('branchId') branchId: string, @Query() q: AvailabilityQueryDto) {
    return this.availability.availability({
      branchId,
      serviceId: q.serviceId,
      date: q.date,
      employeeId: q.employeeId,
      leadMinutes: q.leadMinutes,
    });
  }

  @Post('bookings/appointments')
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Request an appointment at a specific time',
    description: 'Creates a pending request that holds the slot until the shop answers or the hold expires. Send an idempotencyKey to make retries safe.',
  })
  createAppointment(@CurrentUser() user: RequestUser, @Body() dto: CreateAppointmentDto) {
    return this.bookings.createAppointment(user.id, dto);
  }

  @Post('bookings/queue')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Request a queue spot for a day; the ticket number is issued when the shop accepts' })
  createQueue(@CurrentUser() user: RequestUser, @Body() dto: CreateQueueDto) {
    return this.bookings.createQueueBooking(user.id, dto);
  }

  @Get('bookings/mine')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'My bookings' })
  mine(@CurrentUser() user: RequestUser) {
    return this.bookings.mine(user.id);
  }

  @Post('bookings/:bookingId/cancel')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Cancel my booking; late cancellation is recorded, never charged automatically' })
  cancel(@CurrentUser() user: RequestUser, @Param('bookingId') bookingId: string, @Body() dto: ReasonDto) {
    return this.bookings.cancelByCustomer(user.id, bookingId, dto.reason);
  }

  @Get('branches/:branchId/bookings')
  @Permissions(PERMISSIONS.bookingRead)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Bookings of one branch for a date, or for a from/to range' })
  forBranch(
    @Param('branchId') branchId: string,
    @Query() q: BranchBookingsQueryDto,
    @Req() req: { access: Access },
  ) {
    return this.bookings.forBranch(req.access, branchId, { date: q.date, from: q.from, to: q.to, status: q.status, scope: q.scope });
  }

  @Post('bookings/:bookingId/confirm')
  @Permissions(PERMISSIONS.bookingManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Shop accepts the request; a queue booking gets its ticket number here' })
  confirm(@CurrentUser() user: RequestUser, @Param('bookingId') bookingId: string, @Req() req: { access: Access }) {
    return this.bookings.confirm(user.id, req.access, bookingId);
  }

  @Post('bookings/:bookingId/reject')
  @Permissions(PERMISSIONS.bookingManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Shop rejects the request' })
  reject(@CurrentUser() user: RequestUser, @Param('bookingId') bookingId: string, @Body() dto: ReasonDto, @Req() req: { access: Access }) {
    return this.bookings.reject(user.id, req.access, bookingId, dto.reason);
  }

  @Post('bookings/:bookingId/approaching')
  @Permissions(PERMISSIONS.bookingManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Mark that the customer turn is near' })
  approaching(@CurrentUser() user: RequestUser, @Param('bookingId') bookingId: string, @Req() req: { access: Access }) {
    return this.bookings.markApproaching(user.id, req.access, bookingId);
  }

  @Post('bookings/:bookingId/start')
  @Permissions(PERMISSIONS.bookingManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Service started' })
  start(@CurrentUser() user: RequestUser, @Param('bookingId') bookingId: string, @Req() req: { access: Access }) {
    return this.bookings.startService(user.id, req.access, bookingId);
  }

  @Post('bookings/:bookingId/complete')
  @Permissions(PERMISSIONS.bookingManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Service completed; only then can the customer review it' })
  complete(@CurrentUser() user: RequestUser, @Param('bookingId') bookingId: string, @Req() req: { access: Access }) {
    return this.bookings.complete(user.id, req.access, bookingId);
  }

  @Post('bookings/:bookingId/no-show')
  @Permissions(PERMISSIONS.bookingManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Record that the customer did not come' })
  noShow(@CurrentUser() user: RequestUser, @Param('bookingId') bookingId: string, @Body() dto: ReasonDto, @Req() req: { access: Access }) {
    return this.bookings.noShow(user.id, req.access, bookingId, dto.reason);
  }

  @Post('bookings/:bookingId/assign')
  @Permissions(PERMISSIONS.bookingManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Move the booking to another employee, audited' })
  assign(@CurrentUser() user: RequestUser, @Param('bookingId') bookingId: string, @Body() dto: AssignDto, @Req() req: { access: Access }) {
    return this.bookings.assignEmployee(user.id, req.access, bookingId, dto.employeeId);
  }

  @Get('branches/:branchId/queue')
  @Permissions(PERMISSIONS.queueManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: "Today's queue with a wait estimate, marked as an estimate" })
  queue(@Param('branchId') branchId: string, @Req() req: { access: Access }) {
    return this.bookings.queue(req.access, branchId);
  }

  @Post('branches/:branchId/queue/walk-in')
  @Permissions(PERMISSIONS.queueManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Add a customer who is standing at the shop' })
  walkIn(@CurrentUser() user: RequestUser, @Param('branchId') branchId: string, @Body() dto: WalkInDto, @Req() req: { access: Access }) {
    return this.bookings.addWalkIn(user.id, req.access, branchId, dto);
  }

  @Post('branches/:branchId/queue/next')
  @Permissions(PERMISSIONS.queueManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Call the next waiting ticket' })
  next(@CurrentUser() user: RequestUser, @Param('branchId') branchId: string, @Req() req: { access: Access }) {
    return this.bookings.callNext(user.id, req.access, branchId);
  }

  // ---- Deposit: the customer pays the business directly. The app only shows details. ----

  @Public()
  @Get('public/branches/:branchId/payment-details')
  @ApiOperation({ summary: "A branch's own receiving details for deposits, display only" })
  publicPaymentDetails(@Param('branchId') branchId: string) {
    return this.paymentDetails.listPublic(branchId);
  }

  @Get('bookings/:bookingId/deposit')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Deposit amount, receiving details, WhatsApp and call links, and the no-liability notice' })
  deposit(@CurrentUser() user: RequestUser, @Param('bookingId') bookingId: string, @Req() req: { access: Access }) {
    return this.bookings.depositInfo(user.id, req.access, bookingId);
  }

  @Post('bookings/:bookingId/deposit-sent')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Customer says they sent the deposit; the branch still has to confirm it' })
  depositSent(@CurrentUser() user: RequestUser, @Param('bookingId') bookingId: string) {
    return this.bookings.claimDeposit(user.id, bookingId);
  }

  @Post('bookings/:bookingId/deposit-received')
  @Permissions(PERMISSIONS.bookingManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Branch confirms the deposit arrived; the booking then confirms' })
  depositReceived(@CurrentUser() user: RequestUser, @Param('bookingId') bookingId: string, @Req() req: { access: Access }) {
    return this.bookings.confirmDeposit(req.access, user.id, bookingId);
  }

  @Post('bookings/:bookingId/deposit-not-received')
  @Permissions(PERMISSIONS.bookingManage)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Branch says the deposit never arrived; the booking lapses and the slot is freed' })
  depositNotReceived(
    @CurrentUser() user: RequestUser,
    @Param('bookingId') bookingId: string,
    @Body() dto: ReasonDto,
    @Req() req: { access: Access },
  ) {
    return this.bookings.rejectDeposit(req.access, user.id, bookingId, dto.reason);
  }

  @Get('branches/:branchId/payment-details')
  @Permissions(PERMISSIONS.branchUpdate)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'All receiving details of a branch, active and inactive' })
  branchPaymentDetails(@Param('branchId') branchId: string, @Req() req: { access: Access }) {
    return this.paymentDetails.listForBranch(req.access, branchId);
  }

  @Post('branches/:branchId/payment-details')
  @Permissions(PERMISSIONS.branchUpdate)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Add a receiving detail (Vodafone Cash, InstaPay, bank) with a label' })
  addPaymentDetail(@Param('branchId') branchId: string, @Body() dto: PaymentDetailDto, @Req() req: { access: Access }) {
    return this.paymentDetails.create(req.access, branchId, dto);
  }

  @Patch('payment-details/:id')
  @Permissions(PERMISSIONS.branchUpdate)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Edit or deactivate a receiving detail' })
  updatePaymentDetail(@Param('id') id: string, @Body() dto: UpdatePaymentDetailDto, @Req() req: { access: Access }) {
    return this.paymentDetails.update(req.access, id, dto);
  }

  @Delete('payment-details/:id')
  @Permissions(PERMISSIONS.branchUpdate)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Remove a receiving detail' })
  removePaymentDetail(@Param('id') id: string, @Req() req: { access: Access }) {
    return this.paymentDetails.remove(req.access, id);
  }
}
