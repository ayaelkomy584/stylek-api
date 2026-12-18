import { Module } from '@nestjs/common';
import { InviteService } from './invite.service';

/**
 * The invite programme on its own, so the accounts, businesses and bookings
 * modules can all reach it without importing each other.
 */
@Module({
  providers: [InviteService],
  exports: [InviteService],
})
export class InviteModule {}
