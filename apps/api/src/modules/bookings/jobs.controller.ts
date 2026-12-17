import { Controller, Headers, NotFoundException, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { jobTokenAccepted } from '../../common/job-token';
import { recordJobRun } from '../../common/job-run';
import { PrismaService } from '../../common/prisma/prisma.service';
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
  constructor(
    private readonly availability: AvailabilityService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * The token the scheduled job presents, derived from JWT_SECRET (see
   * common/job-token.ts). No plaintext job token exists anywhere.
   */
  @Public()
  @Post('booking-expiry')
  @ApiOperation({ summary: 'Expire every request the branch never answered, and tell the customer' })
  async run(@Headers('x-jobs-token') token: string) {
    if (!jobTokenAccepted(token, 'booking-expiry')) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found' });
    }
    const expired = await this.availability.expireStale();
    await recordJobRun(this.prisma, 'booking-expiry', { expired });
    return { expired };
  }
}
