import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import QRCode from 'qrcode';
import { BRANCH_CARD_ARABIC, BRANCH_CARD_LATIN, branchCard, qrWithLogo, stylekMark } from './branch-card';
import { cardSheetHtml } from './card-sheet';
import { PrismaService } from '../../common/prisma/prisma.service';
import { publiclyVisibleBusinessWhere } from '../../common/subscription-gate';
import { publicBase } from '../../common/branch-links';
import { renderBranchPage, type PageData } from './page';
import { BookingsService } from '../bookings/bookings.service';
import { ACTIVE_STATUSES } from '../bookings/booking-status';
import { normalisePhone } from '../auth/otp.service';

/** Sunday first, the order the hours list is read in. */
const WEEKDAYS_SHOWN = [0, 1, 2, 3, 4, 5, 6];
/** The product owner's word for a branch that is shut that day. */
const CLOSED_AR = 'مقفول';

/** The weekday names the app already uses, so the page and the app agree. */
const WEEKDAY_AR: Record<number, string> = {
  0: 'الأحد',
  1: 'الاثنين',
  2: 'الثلاثاء',
  3: 'الأربعاء',
  4: 'الخميس',
  5: 'الجمعة',
  6: 'السبت',
};

export const QR_SIZE_DEFAULT = 1024;
export const QR_SIZE_MIN = 256;
export const QR_SIZE_MAX = 2048;
/** The printed card's width in millimetres: what a centre actually puts on the counter. */
export const CARD_WIDTH_DEFAULT_MM = 90;
/** An address that is still the old UUID form, from a card printed before slugs. */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CARD_WIDTH_MIN_MM = 40;
export const CARD_WIDTH_MAX_MM = 200;
/** A branch cannot hand out more than this many tickets in one day. */
export const TICKETS_PER_DAY_MAX = 500;
/**
 * A booking made from the printed code cannot be for a time inside this many
 * hours: the shop has to be able to call and confirm before the customer walks in.
 */
export const GUEST_LEAD_HOURS = 2;

@Injectable()
export class PublicPageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
  ) {}

  /**
   * What "live" means for a printed code: an active branch of an approved
   * business whose subscription is running. The page and the PNG must agree on
   * this, or a centre prints a code that leads nowhere.
   */
  /**
   * A branch by either address it answers to: its slug (what a card prints) or its
   * UUID (what earlier cards printed, and what the app used before slugs existed).
   * Both resolve to the same live branch; nothing else about them differs.
   */
  private async liveBranch(idOrSlug: string) {
    return this.prisma.branch.findFirst({
      where: {
        deletedAt: null,
        status: 'active',
        business: publiclyVisibleBusinessWhere(),
        ...(UUID_PATTERN.test(idOrSlug) ? { id: idOrSlug } : { slug: idOrSlug }),
      },
      select: {
        id: true,
        slug: true,
        business: { select: { avatarBytes: true, avatarContentType: true, avatarUpdatedAt: true } },
      },
    });
  }

  /**
   * Where a printed code should point. The slug is the address; a branch created
   * before slugs existed falls back to its UUID until the backfill has run.
   */
  private addressOf(branch: { id: string; slug: string | null }): string {
    return branch.slug ?? branch.id;
  }

  /** The address a printed code points at. The path never changes, only the host. */
  pageUrl(address: string): string {
    return `${publicBase()}/b/${address}`;
  }

  /**
   * The code itself: pure black on white, a four-module quiet margin, nothing
   * drawn inside it. A logo is what makes a counter code fail to scan.
   */
  async qrPng(branchId: string, size?: number): Promise<{ buffer: Buffer; url: string; size: number }> {
    // No image for a branch that is not live: nobody prints a code before it works.
    const branch = await this.liveBranch(branchId);
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'This branch is not live yet' });
    const pixels = Math.min(QR_SIZE_MAX, Math.max(QR_SIZE_MIN, Math.round(size ?? QR_SIZE_DEFAULT)));
    const url = this.pageUrl(this.addressOf(branch));
    const buffer = await QRCode.toBuffer(url, {
      type: 'png',
      width: pixels,
      margin: 4,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000ff', light: '#ffffffff' },
    });
    return { buffer, url, size: pixels };
  }

  /**
   * The centre's own name and mark for the card's header. One business, one mark:
   * every branch of the same centre carries the same logo above its code.
   */
  private async businessHeader(
    branchId: string,
  ): Promise<{ name: string; logo: Buffer | null }> {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId },
      select: {
        business: {
          select: { nameAr: true, avatarBytes: true, avatarUpdatedAt: true },
        },
      },
    });
    const business = branch?.business;
    const logo =
      business?.avatarBytes && business.avatarUpdatedAt ? Buffer.from(business.avatarBytes) : null;
    return { name: business?.nameAr ?? '', logo };
  }

  /**
   * The printed card: the code with the centre's logo inside it, the booking
   * sentence, and the page address as text. The logo is the centre's own, and the
   * STYLEK comb stands in until it uploads one.
   */
  async cardPng(
    branchId: string,
    widthMm?: number,
  ): Promise<{ buffer: Buffer; url: string; widthMm: number }> {
    const branch = await this.liveBranch(branchId);
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'This branch is not live yet' });
    const url = this.pageUrl(this.addressOf(branch));
    const header = await this.businessHeader(branchId);
    // The comb is always inside the code; the centre's own logo sits in the header.
    const qr = await qrWithLogo(url, { size: 900, logo: stylekMark() });
    const mm = Math.min(CARD_WIDTH_MAX_MM, Math.max(CARD_WIDTH_MIN_MM, Math.round(widthMm ?? CARD_WIDTH_DEFAULT_MM)));
    const buffer = await branchCard({
      title: header.name,
      headerLogo: header.logo,
      latin: BRANCH_CARD_LATIN,
      arabic: BRANCH_CARD_ARABIC,
      link: url,
      qrPng: qr,
      widthMm: mm,
    });
    return { buffer, url, widthMm: mm };
  }

  /**
   * The sheet a centre prints from: the card at its real millimetre size, and a
   * print button. Nothing else on it, because the only thing on the paper should
   * be the card.
   */
  async cardPage(idOrSlug: string): Promise<{ html: string; live: boolean; slug: string | null }> {
    const branch = await this.liveBranch(idOrSlug);
    if (!branch) return { html: cardSheetHtml(null), live: false, slug: null };
    return { html: cardSheetHtml(this.addressOf(branch)), live: true, slug: branch.slug };
  }

  /** Everything the page shows, in one query, so it renders in a single round trip. */
  async page(idOrSlug: string): Promise<{ html: string; live: boolean; slug: string | null }> {
    const base = publicBase();
    const branch = await this.prisma.branch.findFirst({
      // The same gate as the PNG: a branch that is not live shows the page's
      // one sentence instead of its services.
      where: {
        deletedAt: null,
        status: 'active',
        business: publiclyVisibleBusinessWhere(),
        ...(UUID_PATTERN.test(idOrSlug) ? { id: idOrSlug } : { slug: idOrSlug }),
      },
      select: {
        id: true,
        slug: true,
        nameAr: true,
        phone: true,
        governorate: true,
        city: true,
        area: true,
        addressLine: true,
        lat: true,
        lng: true,
        status: true,
        timezone: true,
        business: {
          select: {
            id: true,
            nameAr: true,
            status: true,
            avatarUpdatedAt: true,
            photos: { select: { id: true }, orderBy: { position: 'asc' } },
          },
        },
        // Every day, closed ones included: a customer must be able to tell
        // "closed" from "we forgot to say".
        workingHours: { orderBy: [{ weekday: 'asc' }, { opensAt: 'asc' }] },
        services: {
          // The centre decides which services appear here, and a service may
          // have no price at all.
          where: { isActive: true, deletedAt: null, isPublic: true },
          orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
          select: { id: true, nameAr: true, priceEgp: true },
        },
      },
    });
    if (!branch || branch.business?.status !== 'approved') {
      // The one sentence, and live:false so the route answers as gone rather
      // than as a page that still works.
      return { live: false, slug: null, html: renderBranchPage({
        branchId: idOrSlug,
        branchName: '',
        businessName: '',
        logoUrl: null,
        photos: [],
        addressLines: [],
        phone: null,
        hours: [],
        services: [],
        mapUrl: null,
        unavailable: true,
      } as PageData) };
    }
    const businessId = branch.business.id;
    const data: PageData = {
      // The UUID, not the slug: the page's booking form posts to the branch by id.
      branchId: branch.id,
      branchName: branch.nameAr,
      businessName: branch.business.nameAr,
      logoUrl: branch.business.avatarUpdatedAt ? `${base}/api/businesses/${businessId}/avatar` : null,
      photos: branch.business.photos.map((p) => `${base}/api/businesses/${businessId}/photos/${p.id}`),
      addressLines: [branch.addressLine, [branch.area, branch.city, branch.governorate].filter(Boolean).join('، ')],
      phone: branch.phone,
      hours: WEEKDAYS_SHOWN.map((weekday) => {
        const open = branch.workingHours.filter((h) => h.weekday === weekday && !h.isClosed);
        return {
          weekday: WEEKDAY_AR[weekday] ?? '',
          text: open.length ? open.map((h) => `${h.opensAt} – ${h.closesAt}`).join('، ') : CLOSED_AR,
        };
      }),
      openWeekdays: WEEKDAYS_SHOWN.filter((weekday) =>
        branch.workingHours.some((h) => h.weekday === weekday && !h.isClosed),
      ),
      services: branch.services.map((s) => ({
        id: s.id,
        nameAr: s.nameAr,
        priceEgp: s.priceEgp == null ? null : String(Number(s.priceEgp)),
      })),
      mapUrl: branch.lat != null && branch.lng != null ? `https://maps.google.com/?q=${branch.lat},${branch.lng}` : null,
      timezone: branch.timezone,
      weekdays: [0, 1, 2, 3, 4, 5, 6].map((i) => WEEKDAY_AR[i]),
      leadMinutes: GUEST_LEAD_HOURS * 60,
    };
    return { live: true, slug: branch.slug ?? null, html: renderBranchPage(data) };
  }

  /**
   * A ticket for someone standing in the shop, with no account and no booking:
   * the name they typed is the whole identity. Same daily numbering as the
   * counter, so the two never collide.
   */
  async takeTicket(branchId: string, dto: { name: string; serviceId?: string; serviceIds?: string[] }) {
    const name = (dto.name ?? '').trim();
    if (name.length < 2) {
      throw new BadRequestException({ code: 'NAME_REQUIRED', message: 'Type the name the shop should call' });
    }
    if (name.length > 80) {
      throw new BadRequestException({ code: 'NAME_TOO_LONG', message: 'The name is longer than 80 characters' });
    }

    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, deletedAt: null, business: publiclyVisibleBusinessWhere() },
      select: { id: true, businessId: true, nameAr: true },
    });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'This branch is not available' });

    const ticketServiceIds = [...new Set([dto.serviceId, ...(dto.serviceIds ?? [])].filter(Boolean))] as string[];
    if (ticketServiceIds.length) {
      const offered = await this.prisma.service.count({
        where: { id: { in: ticketServiceIds }, branchId, isActive: true, deletedAt: null },
      });
      if (offered !== ticketServiceIds.length) {
        throw new NotFoundException({ code: 'SERVICE_NOT_FOUND', message: 'This service is not offered here' });
      }
    }

    const serviceDate = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
    return this.prisma.$transaction(async (tx) => {
      // Serialise on the branch so two phones scanning at once cannot take the
      // same ticket number.
      await tx.$queryRaw`SELECT id FROM branches WHERE id = ${branchId}::uuid FOR UPDATE`;
      const last = await tx.queueEntry.findFirst({
        where: { branchId, serviceDate },
        orderBy: { ticketNumber: 'desc' },
        select: { ticketNumber: true },
      });
      const ticketNumber = (last?.ticketNumber ?? 0) + 1;
      if (ticketNumber > TICKETS_PER_DAY_MAX) {
        throw new BadRequestException({ code: 'QUEUE_CLOSED', message: 'This queue is full for today' });
      }
      const entry = await tx.queueEntry.create({
        data: {
          businessId: branch.businessId,
          branchId,
          visitorName: name,
          serviceId: ticketServiceIds[0] ?? null,
          serviceIds: ticketServiceIds,
          ticketNumber,
          serviceDate,
          status: 'waiting',
        },
        select: { id: true, ticketNumber: true, joinedAt: true },
      });
      const waitingAhead = await tx.queueEntry.findMany({
        where: { branchId, serviceDate, status: 'waiting', ticketNumber: { lt: ticketNumber } },
        select: {
          service: { select: { durationMinutes: true } },
          booking: { select: { service: { select: { durationMinutes: true } } } },
        },
      });
      const ahead = waitingAhead.length;
      const estimatedWaitMinutes = waitingAhead.reduce(
        (sum, row) => sum + (row.service?.durationMinutes ?? row.booking?.service.durationMinutes ?? 0),
        0,
      );
      return {
        id: entry.id,
        ticketNumber: entry.ticketNumber,
        ahead,
        estimatedWaitMinutes,
        serviceDate: serviceDate.toISOString().slice(0, 10),
        branchName: branch.nameAr,
      };
    });
  }

  /**
   * A booking from the page: a name and a phone, nothing else, no account.
   *
   * The phone gets a real customer row marked guest and unverified, and the
   * ordinary booking path runs against it, so every downstream reader keeps a
   * customer to point at. The row has no way to log in; when that phone signs
   * up, the signup claims it instead of creating a second one.
   */
  async guestBooking(
    branchId: string,
    dto: { name: string; phone: string; serviceId: string; serviceIds?: string[]; startsAt: string },
  ) {
    const name = (dto.name ?? '').trim().replace(/\s+/g, ' ');
    if (name.length < 2) {
      throw new BadRequestException({ code: 'NAME_REQUIRED', message: 'Type your name' });
    }
    if (name.length > 80) {
      throw new BadRequestException({ code: 'NAME_TOO_LONG', message: 'The name is longer than 80 characters' });
    }
    const phone = normalisePhone((dto.phone ?? '').trim());
    if (!/^\+\d{8,15}$/.test(phone)) {
      throw new BadRequestException({ code: 'PHONE_INVALID', message: 'Type a phone number the shop can call' });
    }

    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, deletedAt: null, business: publiclyVisibleBusinessWhere() },
      select: { id: true, nameAr: true, businessId: true, acceptingBookings: true },
    });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'This branch is not available' });
    if (!branch.acceptingBookings) {
      throw new ConflictException({ code: 'NOT_ACCEPTING', message: 'This branch is not taking bookings right now' });
    }

    const bookingServiceIds = [...new Set([dto.serviceId, ...(dto.serviceIds ?? [])].filter(Boolean))];
    const offered = await this.prisma.service.count({
      where: { id: { in: bookingServiceIds }, branchId, isActive: true, deletedAt: null, isPublic: true },
    });
    if (offered !== bookingServiceIds.length) {
      throw new NotFoundException({ code: 'SERVICE_NOT_FOUND', message: 'This service is not offered here' });
    }

    const startsAt = new Date(dto.startsAt);
    if (Number.isNaN(startsAt.getTime())) {
      throw new BadRequestException({ code: 'INVALID_START', message: 'Pick a time' });
    }
    // The shop calls to confirm, so the customer cannot be walking in within the
    // hour. The two-hour rule is checked here, before a customer row exists.
    if (startsAt.getTime() - Date.now() < GUEST_LEAD_HOURS * 60 * 60 * 1000) {
      throw new BadRequestException({ code: 'SLOT_TOO_SOON', message: 'Pick a time more than two hours from now' });
    }

    const customer = await this.guestCustomer(phone, name);

    // One open guest booking per phone per branch: the counter cannot end up
    // holding two tables for the same number.
    const open = await this.prisma.booking.findFirst({
      where: { branchId, customerUserId: customer.id, status: { in: ACTIVE_STATUSES }, source: 'qr' },
      select: { id: true },
    });
    if (open) {
      throw new ConflictException({
        code: 'GUEST_BOOKING_EXISTS',
        message: 'This phone already has an open booking at this branch',
      });
    }

    const booking = await this.bookings.createAppointment(customer.id, {
      branchId,
      serviceId: dto.serviceId,
      serviceIds: bookingServiceIds,
      startsAt: startsAt.toISOString(),
      source: 'qr',
    });
    return {
      id: booking.id,
      status: booking.status,
      scheduledAt: booking.scheduledAt,
      branchName: branch.nameAr,
      customerName: customer.fullName,
    };
  }

  /**
   * The customer row a phone books under. A phone that already has one reuses
   * it, guest or not; only a phone with nothing gets a new guest row.
   */
  private async guestCustomer(phone: string, name: string) {
    const existing = await this.prisma.user.findUnique({
      where: { phone },
      select: { id: true, fullName: true, deletedAt: true, isGuest: true },
    });
    if (existing && !existing.deletedAt) {
      // An anonymous page must never attach a booking to a real person's
      // account, and must never answer with their name: that would turn a phone
      // number into a name and put bookings into a stranger's history. A real
      // account signs in to book for itself.
      if (!existing.isGuest) {
        throw new ConflictException({
          code: 'PHONE_HAS_ACCOUNT',
          message: 'This number already has an account. Sign in to book.',
        });
      }
      // A shadow row made by an earlier booking from this page is not a login,
      // so it can be reused; it still carries only the name typed there.
      return { id: existing.id, fullName: existing.fullName };
    }
    if (existing?.deletedAt) {
      throw new ConflictException({ code: 'PHONE_UNAVAILABLE', message: 'This phone number cannot be used here' });
    }
    const [firstName, ...rest] = name.split(' ');
    try {
      const created = await this.prisma.user.create({
        data: {
          phone,
          fullName: name,
          firstName,
          lastName: rest.length ? rest.join(' ') : null,
          accountType: 'customer',
          isGuest: true,
          phoneVerifiedAt: null,
        },
        select: { id: true, fullName: true },
      });
      return created;
    } catch (error) {
      // Two phones scanning at once with the same number: the loser reads the row.
      if (typeof error === 'object' && error && (error as { code?: string }).code === 'P2002') {
        const row = await this.prisma.user.findUnique({ where: { phone }, select: { id: true, fullName: true } });
        if (row) return row;
      }
      throw error;
    }
  }
}
