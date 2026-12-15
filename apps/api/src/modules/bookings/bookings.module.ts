import { Module } from '@nestjs/common';
import { AvailabilityService } from './availability.service';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { BookingJobsController } from './jobs.controller';
import { PaymentDetailsService } from './payment-details.service';

@Module({
  controllers: [BookingsController, BookingJobsController],
  providers: [BookingsService, AvailabilityService, PaymentDetailsService],
  exports: [BookingsService, AvailabilityService, PaymentDetailsService],
})
export class BookingsModule {}
