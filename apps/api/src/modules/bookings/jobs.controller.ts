import { Controller, Headers, NotFoundException, Post } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { AvailabilityService } from './availability.service';

/**
 * The scheduled sweep. It runs on its own clock, not because somebody opened the
 * app, so a request that lapses at 3am is marked expired and the customer is told
 * then, not hours later when a screen happens to load.
 */
@ApiTags('internal')
@Controller('internal/jobs')
export class BookingJobsController {
  constructor(private readonly availability: AvailabilityService) {}

  /**
   * A token for the scheduled job that is not stored anywhere in plain text: it
   * is derived from JWT_SECRET, which the service already holds. The old
   * JOBS_TOKEN is still accepted while the caller moves over; once nothing uses
   * it, it goes. Compared in constant time, and never logged.
   */
  private tokenAccepted(given: string | undefined, job: string): boolean {
    if (!given) return false;
    const legacy = process.env.JOBS_TOKEN;
    if (legacy) {
      const a = Buffer.from(given);
      const b = Buffer.from(legacy);
      if (a.length === b.length && timingSafeEqual(a, b)) return true;
    }
    const secret = process.env.JWT_SECRET;
    if (!secret) return false;
    const derived = createHmac('sha256', secret).update(`stylek-jobs:${job}`).digest('hex');
    const a = Buffer.from(given);
    const b = Buffer.from(derived);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  @Public()
  @Post('booking-expiry')
  @ApiOperation({ summary: 'Expire every request the branch never answered, and tell the customer' })
  async run(@Headers('x-jobs-token') token: string) {
    if (!this.tokenAccepted(token, 'booking-expiry')) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found' });
    }
    const expired = await this.availability.expireStale();
    return { expired };
  }
}
