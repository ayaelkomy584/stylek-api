import { Module } from '@nestjs/common';
import { AvailabilityService } from './availability.service';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { BookingJobsController } from './jobs.controller';
import { PaymentDetailsService } from './payment-details.service';
import { InviteModule } from '../businesses/invite.module';

@Module({
  imports: [InviteModule],
  controllers: [BookingsController, BookingJobsController],
  providers: [BookingsService, AvailabilityService, PaymentDetailsService],
  exports: [BookingsService, AvailabilityService, PaymentDetailsService],
})
export class BookingsModule {}
