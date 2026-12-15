import { Controller, Headers, NotFoundException, Post } from '@nestjs/common';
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

  @Public()
  @Post('booking-expiry')
  @ApiOperation({ summary: 'Expire every request the branch never answered, and tell the customer' })
  async run(@Headers('x-jobs-token') token: string) {
    const expected = process.env.JOBS_TOKEN;
    if (!expected || token !== expected) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found' });
    }
    const expired = await this.availability.expireStale();
    return { expired };
  }
}
