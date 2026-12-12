import { Module } from '@nestjs/common';
import { AvailabilityService } from './availability.service';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { PaymentDetailsService } from './payment-details.service';

@Module({
  controllers: [BookingsController],
  providers: [BookingsService, AvailabilityService, PaymentDetailsService],
  exports: [BookingsService, AvailabilityService, PaymentDetailsService],
})
export class BookingsModule {}
