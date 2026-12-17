import { createHmac } from 'node:crypto';
import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';
import { requestExpiresAt } from '../src/modules/bookings/request-window';

// The scheduled job presents a token derived from JWT_SECRET; there is no
// plaintext job token anywhere, so the test derives it the same way.
const jobToken = (): string =>
  createHmac('sha256', process.env.JWT_SECRET as string).update('stylek-jobs:booking-expiry').digest('hex');

const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const dayOffset = (days: number): string => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

describe('A request the branch never answered', () => {
  describe('the window the owner set', () => {
    const now = new Date('2026-12-16T00:00:00.000Z');

    it('lasts twelve hours when the appointment is far away', () => {
      const expires = requestExpiresAt(new Date(now.getTime() + 72 * HOUR), now);
      expect(expires.toISOString()).toBe(new Date(now.getTime() + 12 * HOUR).toISOString());
    });

    it('stops two hours before the appointment when that comes first', () => {
      const appointment = new Date(now.getTime() + 10 * HOUR); // 10:00 from midnight
      const expires = requestExpiresAt(appointment, now);
      expect(expires.toISOString()).toBe(new Date(appointment.getTime() - 2 * HOUR).toISOString());
    });

    it('never gives less than fifteen minutes, even inside the cut-off', () => {
      const expires = requestExpiresAt(new Date(now.getTime() + 30 * MINUTE), now);
      expect(expires.toISOString()).toBe(new Date(now.getTime() + 15 * MINUTE).toISOString());
    });
  });

  describe('lapsing on its own clock', () => {
    let f: Fixtures;
    let customerToken: string;
    let customerId: string;
    let serviceId: string;
    let date = dayOffset(3);

    beforeAll(async () => {
      f = await bootApp();
      customerToken = await f.tokenFor('customer@fixture.invalid');
      customerId = (await f.prisma.user.findFirstOrThrow({ where: { email: 'customer@fixture.invalid' } })).id;
      serviceId = (await f.prisma.service.findFirstOrThrow({ where: { branchId: f.ids.branchA1, nameAr: 'حلاقة شعر' } })).id;
      await f.prisma.booking.deleteMany({ where: { branchId: f.ids.branchA1 } });
      await f.prisma.appointmentSlot.deleteMany({ where: { branchId: f.ids.branchA1 } });
    });

    afterAll(async () => {
      await f.app.close();
    });

    it('marks it expired and tells the customer, with nobody opening the app', async () => {
      const availability = await request(f.app.getHttpServer())
        .get(`/api/public/branches/${f.ids.branchA1}/availability?serviceId=${serviceId}&date=${date}`)
        .expect(200);
      const free = availability.body.slots.find((s: { available: boolean }) => s.available);
      expect(free).toBeTruthy();

      const created = await request(f.app.getHttpServer())
        .post('/api/bookings/appointments')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ branchId: f.ids.branchA1, serviceId, startsAt: free.startsAt, idempotencyKey: 'expiry-case-1' })
        .expect(201);
      expect(created.body.status).toBe('pending');
      expect(created.body.expiresAt).toBeTruthy();
      const bookingId = created.body.id as string;

      // The appointment is days away, so the window is twelve hours, not the
      // branch's old fifteen-minute hold.
      const windowMs = new Date(created.body.expiresAt).getTime() - Date.now();
      expect(windowMs).toBeGreaterThan(11 * HOUR);

      // Stand the clock still: shorten the window to a minute and leave it alone.
      await f.prisma.booking.update({ where: { id: bookingId }, data: { expiresAt: new Date(Date.now() + MINUTE) } });
      await new Promise((resolve) => setTimeout(resolve, MINUTE + 5_000));

      // Nothing has touched the app: the only call now is the scheduled job.
      const run = await request(f.app.getHttpServer())
        .post('/api/internal/jobs/booking-expiry')
        .set('x-jobs-token', jobToken())
        .expect(201);
      expect(run.body.expired).toBeGreaterThanOrEqual(1);

      const lapsed = await f.prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
      expect(lapsed.status).toBe('expired');

      const notices = await f.prisma.notification.findMany({
        where: { userId: customerId, type: 'booking_expired', data: { path: ['bookingId'], equals: bookingId } },
      });
      expect(notices.length).toBe(1);
      const data = notices[0].data as Record<string, unknown>;
      expect(data.bookingId).toBe(bookingId);
      expect(data.branchId).toBe(f.ids.branchA1);
      expect(data.branchName).toBeTruthy();
      expect(data.localDate).toBeTruthy();
      expect(data.localTime).toBeTruthy();
      // Same shape as the other booking notices: no sentence on the row.
      expect(Object.keys(data)).not.toContain('title');
      expect(Object.keys(data)).not.toContain('body');

      // And the slot is free again.
      const after = await request(f.app.getHttpServer())
        .get(`/api/public/branches/${f.ids.branchA1}/availability?serviceId=${serviceId}&date=${date}`)
        .expect(200);
      expect(
        after.body.slots.find((s: { startsAt: string; employeeId: string }) => s.startsAt === free.startsAt && s.employeeId === free.employeeId)
          .available,
      ).toBe(true);
    }, 90_000);

    it('refuses the job without the token', async () => {
      await request(f.app.getHttpServer()).post('/api/internal/jobs/booking-expiry').expect(404);
    });

    it('refuses a token derived for a different job', async () => {
      const other = createHmac('sha256', process.env.JWT_SECRET as string)
        .update('stylek-jobs:subscription-reminders')
        .digest('hex');
      await request(f.app.getHttpServer())
        .post('/api/internal/jobs/booking-expiry')
        .set('x-jobs-token', other)
        .expect(404);
    });
  });
});
