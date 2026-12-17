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
   * The token the scheduled job presents. It is derived from JWT_SECRET, which
   * the service already holds, so no plaintext job token lives in the
   * environment, in a repository secret or in a dashboard field. Compared in
   * constant time and never logged.
   */
  private tokenAccepted(given: string | undefined): boolean {
    if (!given) return false;
    const secret = process.env.JWT_SECRET;
    if (!secret) return false;
    const derived = createHmac('sha256', secret).update('stylek-jobs:booking-expiry').digest('hex');
    const a = Buffer.from(given);
    const b = Buffer.from(derived);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  @Public()
  @Post('booking-expiry')
  @ApiOperation({ summary: 'Expire every request the branch never answered, and tell the customer' })
  async run(@Headers('x-jobs-token') token: string) {
    if (!this.tokenAccepted(token)) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found' });
    }
    const expired = await this.availability.expireStale();
    return { expired };
  }
}
