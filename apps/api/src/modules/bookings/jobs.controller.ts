import { Controller, Headers, NotFoundException, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { jobTokenAccepted } from '../../common/job-token';
import { recordJobRun } from '../../common/job-run';
import { PrismaService } from '../../common/prisma/prisma.service';
import { warmUpDatabase } from '../../common/prisma/connection-error';
import { Public } from '../../common/decorators/public.decorator';
import { AvailabilityService } from './availability.service';
import { BookingsService } from './bookings.service';
import { InviteService } from '../businesses/invite.service';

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
    private readonly bookings: BookingsService,
    private readonly invite: InviteService,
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
    await warmUpDatabase(this.prisma, 'booking-expiry');
    const expired = await this.availability.expireStale();
    // The same sweep finishes what the clock has finished: a slot that ended, a
    // service that has run its length and a grace that has passed. Without this a
    // booking stays confirmed for ever unless somebody taps, which is a defect on
    // its own: no review can be left and the customer's list lies.
    const completion = await this.bookings.completePastDue();
    await recordJobRun(this.prisma, 'booking-expiry', { expired, completed: completion.completed });
    return { expired, completed: completion.completed };
  }

  /**
   * Guest rows exist only to hold a QR booking made without an account. One that
   * never became a booking is a row nobody can log into, that no screen shows
   * and that no route can delete, so it would sit in the table forever. Thirty
   * days because a guest row is written moments before its booking: a month is
   * far past any race, and still short enough that the table does not fill with
   * rows from a centre that tried the app once.
   */
  @Public()
  @Post('guest-purge')
  @ApiOperation({ summary: 'Remove guest rows that never became a booking' })
  async purgeGuests(@Headers('x-jobs-token') token: string) {
    if (!jobTokenAccepted(token, 'guest-purge')) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found' });
    }
    await warmUpDatabase(this.prisma, 'guest-purge');
    const cutoff = new Date(Date.now() - GUEST_PURGE_AFTER_DAYS * 86_400_000);
    const gone = await this.prisma.user.deleteMany({
      where: {
        isGuest: true,
        createdAt: { lt: cutoff },
        bookings: { none: {} },
        ownedBusinesses: { none: {} },
        queueEntries: { none: {} },
      },
    });
    await recordJobRun(this.prisma, 'guest-purge', { deleted: gone.count, cutoff });
    return { deleted: gone.count, cutoff };
  }

  /**
   * The invite programme's award step. Runs on its own clock, and does nothing at
   * all unless the programme is switched on: no count, no month, no money.
   */
  @Public()
  @Post('invite-rewards')
  @ApiOperation({ summary: 'Grant every free month the invite counts have earned' })
  async inviteRewards(@Headers('x-jobs-token') token: string) {
    if (!jobTokenAccepted(token, 'invite-rewards')) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found' });
    }
    await warmUpDatabase(this.prisma, 'invite-rewards');
    const result = await this.invite.runAwards();
    await recordJobRun(this.prisma, 'invite-rewards', result);
    return result;
  }
}

/** Days a guest row with no booking is kept before the purge job removes it. */
export const GUEST_PURGE_AFTER_DAYS = 30;
