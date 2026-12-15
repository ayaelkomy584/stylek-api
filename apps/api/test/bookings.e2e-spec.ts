import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';

const nextWeekday = (): string => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + 3);
  return date.toISOString().slice(0, 10);
};

describe('Phase 4 booking engine', () => {
  let f: Fixtures;
  let customerToken: string;
  let customerId: string;
  let otherToken: string;
  let staffToken: string;
  let serviceId: string;
  let employeeId: string;
  const date = nextWeekday();

  beforeAll(async () => {
    f = await bootApp();
    customerToken = await f.tokenFor('customer@fixture.invalid');
    staffToken = await f.tokenFor('manager.a1@fixture.invalid');
    const customer = await f.prisma.user.findFirstOrThrow({ where: { email: 'customer@fixture.invalid' } });
    customerId = customer.id;
    const other = await f.prisma.user.upsert({
      where: { phone: '+201000000095' },
      update: {},
      create: { phone: '+201000000095', fullName: '[بيانات تجريبية] عميل آخر', email: 'booker2@fixture.invalid' },
    });
    otherToken = (await request(f.app.getHttpServer()).post('/api/auth/dev-token').send({ userId: other.id }).expect(201)).body.accessToken;

    const service = await f.prisma.service.findFirstOrThrow({ where: { branchId: f.ids.branchA1, nameAr: 'حلاقة شعر' } });
    serviceId = service.id;
    const employee = await f.prisma.employee.findFirstOrThrow({ where: { branchId: f.ids.branchA1 } });
    employeeId = employee.id;

    await f.prisma.booking.deleteMany({ where: { branchId: f.ids.branchA1 } });
    await f.prisma.queueEntry.deleteMany({ where: { branchId: f.ids.branchA1 } });
    await f.prisma.appointmentSlot.deleteMany({ where: { branchId: f.ids.branchA1 } });
    await f.prisma.branch.update({ where: { id: f.ids.branchA1 }, data: { maxConcurrentBookings: null, pendingHoldMinutes: 15 } });
  });

  afterAll(async () => {
    await f.app.close();
  });

  const slotsFor = async () => {
    const res = await request(f.app.getHttpServer())
      .get(`/api/public/branches/${f.ids.branchA1}/availability?serviceId=${serviceId}&date=${date}`)
      .expect(200);
    return res.body;
  };

  it('offers free times inside working hours', async () => {
    const body = await slotsFor();
    expect(body.slots.length).toBeGreaterThan(0);
    const first = body.slots[0];
    expect(first.available).toBe(true);
    // The branch opens at 10:00 on most days and at 14:00 on Friday, so the test
    // reads the opening time of the day it actually asked about instead of
    // assuming one. The instant behind it is UTC; this asserts the wall clock.
    const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
    const opening = await f.prisma.branchWorkingHours.findFirstOrThrow({
      where: { branchId: f.ids.branchA1, weekday, isClosed: false },
      orderBy: { opensAt: 'asc' },
    });
    expect(first.localTime).toBe(opening.opensAt);
    expect(first.localDate).toBe(date);
  });

  it('creates a pending appointment that holds the slot', async () => {
    const body = await slotsFor();
    const slot = body.slots.find((s: { available: boolean }) => s.available);
    const res = await request(f.app.getHttpServer())
      .post('/api/bookings/appointments')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ branchId: f.ids.branchA1, serviceId, startsAt: slot.startsAt, employeeId: slot.employeeId })
      .expect(201);
    expect(res.body.status).toBe('pending');
    expect(res.body.expiresAt).toBeTruthy();

    const after = await slotsFor();
    const same = after.slots.find((s: { startsAt: string; employeeId: string }) => s.startsAt === slot.startsAt && s.employeeId === slot.employeeId);
    expect(same.available).toBe(false);
  });

  it('refuses a second booking on the same slot', async () => {
    const body = await slotsFor();
    const taken = body.slots.find((s: { available: boolean }) => !s.available);
    const res = await request(f.app.getHttpServer())
      .post('/api/bookings/appointments')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ branchId: f.ids.branchA1, serviceId, startsAt: taken.startsAt, employeeId: taken.employeeId })
      .expect(409);
    expect(res.body.error.code).toBe('SLOT_TAKEN');
  });

  it('lets exactly one of five concurrent requests win a slot', async () => {
    const body = await slotsFor();
    const free = body.slots.filter((s: { available: boolean }) => s.available)[0];
    const attempts = await Promise.all(
      [0, 1, 2, 3, 4].map(() =>
        request(f.app.getHttpServer())
          .post('/api/bookings/appointments')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({ branchId: f.ids.branchA1, serviceId, startsAt: free.startsAt, employeeId: free.employeeId }),
      ),
    );
    const created = attempts.filter((r) => r.status === 201);
    const conflicts = attempts.filter((r) => r.status === 409);
    expect(created).toHaveLength(1);
    expect(conflicts).toHaveLength(4);
  });

  it('returns the same booking for a repeated idempotency key', async () => {
    const body = await slotsFor();
    const free = body.slots.find((s: { available: boolean }) => s.available);
    const key = 'idem-test-0001';
    const first = await request(f.app.getHttpServer())
      .post('/api/bookings/appointments')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ branchId: f.ids.branchA1, serviceId, startsAt: free.startsAt, employeeId: free.employeeId, idempotencyKey: key })
      .expect(201);
    const second = await request(f.app.getHttpServer())
      .post('/api/bookings/appointments')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ branchId: f.ids.branchA1, serviceId, startsAt: free.startsAt, employeeId: free.employeeId, idempotencyKey: key })
      .expect(201);
    expect(second.body.id).toBe(first.body.id);
  });

  it('stops a customer confirming their own booking but lets the shop', async () => {
    const mine = await request(f.app.getHttpServer())
      .get('/api/bookings/mine')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    const pending = mine.body.find((b: { status: string }) => b.status === 'pending');

    const denied = await request(f.app.getHttpServer())
      .post(`/api/bookings/${pending.id}/confirm`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
    expect(denied.body.error.code).toBe('PERMISSION_DENIED');

    const confirmed = await request(f.app.getHttpServer())
      .post(`/api/bookings/${pending.id}/confirm`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(201);
    expect(confirmed.body.status).toBe('confirmed');
    expect(confirmed.body.confirmedAt).toBeTruthy();
  });

  it('refuses an impossible status jump', async () => {
    const mine = await request(f.app.getHttpServer()).get('/api/bookings/mine').set('Authorization', `Bearer ${customerToken}`).expect(200);
    const confirmed = mine.body.find((b: { status: string }) => b.status === 'confirmed');
    const res = await request(f.app.getHttpServer())
      .post(`/api/bookings/${confirmed.id}/no-show`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(201);
    expect(res.body.status).toBe('no_show');

    const again = await request(f.app.getHttpServer())
      .post(`/api/bookings/${confirmed.id}/complete`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(409);
    expect(again.body.error.code).toBe('INVALID_TRANSITION');
  });

  it('frees the slot when the customer cancels', async () => {
    const body = await slotsFor();
    const free = body.slots.find((s: { available: boolean }) => s.available);
    const created = await request(f.app.getHttpServer())
      .post('/api/bookings/appointments')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ branchId: f.ids.branchA1, serviceId, startsAt: free.startsAt, employeeId: free.employeeId })
      .expect(201);

    const cancelled = await request(f.app.getHttpServer())
      .post(`/api/bookings/${created.body.id}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ reason: 'ظرف طارئ' })
      .expect(201);
    expect(cancelled.body.status).toBe('cancelled');
    expect(typeof cancelled.body.lateCancellation).toBe('boolean');

    const after = await slotsFor();
    const reopened = after.slots.find((s: { startsAt: string; employeeId: string }) => s.startsAt === free.startsAt && s.employeeId === free.employeeId);
    expect(reopened.available).toBe(true);
  });

  it('expires a stale pending request and returns its capacity', async () => {
    const body = await slotsFor();
    const free = body.slots.find((s: { available: boolean }) => s.available);
    const created = await request(f.app.getHttpServer())
      .post('/api/bookings/appointments')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ branchId: f.ids.branchA1, serviceId, startsAt: free.startsAt, employeeId: free.employeeId })
      .expect(201);

    await f.prisma.booking.update({ where: { id: created.body.id }, data: { expiresAt: new Date(Date.now() - 60000) } });
    await slotsFor();

    const row = await f.prisma.booking.findUniqueOrThrow({ where: { id: created.body.id } });
    expect(row.status).toBe('expired');
    const after = await slotsFor();
    const reopened = after.slots.find((s: { startsAt: string; employeeId: string }) => s.startsAt === free.startsAt && s.employeeId === free.employeeId);
    expect(reopened.available).toBe(true);
  });

  it('issues queue tickets only on acceptance, in order', async () => {
    await f.prisma.queueEntry.deleteMany({ where: { branchId: f.ids.branchA1 } });
    const first = await request(f.app.getHttpServer())
      .post('/api/bookings/queue')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ branchId: f.ids.branchA1, serviceId, date })
      .expect(201);
    const second = await request(f.app.getHttpServer())
      .post('/api/bookings/queue')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ branchId: f.ids.branchA1, serviceId, date })
      .expect(201);
    expect(first.body.queueEntry).toBeNull();

    const a = await request(f.app.getHttpServer())
      .post(`/api/bookings/${first.body.id}/confirm`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(201);
    const b = await request(f.app.getHttpServer())
      .post(`/api/bookings/${second.body.id}/confirm`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(201);
    expect(a.body.queueEntry.ticketNumber).toBe(1);
    expect(b.body.queueEntry.ticketNumber).toBe(2);
  });

  it('serves the queue with an estimate and calls the next ticket', async () => {
    const queue = await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA1}/queue`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(queue.body.waiting).toBeGreaterThanOrEqual(2);
    expect(queue.body.estimate).toBe(true);
    // The counter calls a name, not a number: every row carries the person.
    const customer = await f.prisma.user.findFirstOrThrow({ where: { email: 'customer@fixture.invalid' } });
    for (const entry of queue.body.entries) {
      expect(entry).toHaveProperty('customerName');
    }
    expect(queue.body.entries[0].customerName).toBe(customer.fullName);

    const called = await request(f.app.getHttpServer())
      .post(`/api/branches/${f.ids.branchA1}/queue/next`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(201);
    expect(called.body.ticketNumber).toBe(1);
    expect(called.body.status).toBe('called');
    // The row does not lose its name when it is called.
    expect(called.body.customerName).toBe(customer.fullName);
  });

  it('adds a walk-in with the next ticket', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/branches/${f.ids.branchA1}/queue/walk-in`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ serviceId, name: 'عميل في المحل' })
      .expect(201);
    expect(res.body.queueEntry.ticketNumber).toBeGreaterThan(2);
    expect(res.body.booking.status).toBe('confirmed');
    // A walk-in is named by what the counter typed, not by the staff account.
    expect(res.body.queueEntry.customerName).toBe('عميل في المحل');

    const queue = await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA1}/queue`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    const walkIn = queue.body.entries.find((e: { ticketNumber: number }) => e.ticketNumber === res.body.queueEntry.ticketNumber);
    expect(walkIn.customerName).toBe('عميل في المحل');

    // A walk-in with no typed name belongs to nobody we can name: the staff
    // account that keyed it is not the visitor, so the row says null.
    const nameless = await request(f.app.getHttpServer())
      .post(`/api/branches/${f.ids.branchA1}/queue/walk-in`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ serviceId })
      .expect(201);
    expect(nameless.body.queueEntry.customerName).toBeNull();
    const after = await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA1}/queue`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    const namelessRow = after.body.entries.find((e: { ticketNumber: number }) => e.ticketNumber === nameless.body.queueEntry.ticketNumber);
    expect(namelessRow.customerName).toBeNull();
  });

  it('reassigns an employee and audits it', async () => {
    const other = await f.prisma.employee.create({
      data: {
        businessId: f.ids.businessA,
        branchId: f.ids.branchA1,
        titleAr: 'حلاق ثانٍ',
        services: { create: [{ serviceId }] },
      },
    });
    const mine = await request(f.app.getHttpServer()).get('/api/bookings/mine').set('Authorization', `Bearer ${customerToken}`).expect(200);
    const appointment = mine.body.find((b: { type: string; status: string }) => b.type === 'appointment' && b.status === 'pending');
    const res = await request(f.app.getHttpServer())
      .post(`/api/bookings/${appointment.id}/assign`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ employeeId: other.id })
      .expect(201);
    expect(res.body.employeeId).toBe(other.id);

    const log = await f.prisma.auditLog.findFirst({ where: { entityId: appointment.id, action: 'booking.assign' } });
    expect(log).toBeTruthy();
  });

  it('keeps the policy snapshot after the branch policy changes', async () => {
    const mine = await request(f.app.getHttpServer()).get('/api/bookings/mine').set('Authorization', `Bearer ${customerToken}`).expect(200);
    const booking = mine.body[0];
    const snapshot = booking.policySnapshot;
    await f.prisma.branch.update({ where: { id: f.ids.branchA1 }, data: { freeCancelHours: 2 } });
    const after = await f.prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(after.policySnapshot).toEqual(snapshot);
    await f.prisma.branch.update({ where: { id: f.ids.branchA1 }, data: { freeCancelHours: null } });
  });

  it('enforces the branch concurrency ceiling', async () => {
    await f.prisma.booking.deleteMany({ where: { branchId: f.ids.branchA1, status: { in: ['pending', 'confirmed', 'approaching', 'in_service'] } } });
    await f.prisma.appointmentSlot.deleteMany({ where: { branchId: f.ids.branchA1 } });
    await f.prisma.branch.update({ where: { id: f.ids.branchA1 }, data: { maxConcurrentBookings: 1 } });

    const body = await slotsFor();
    const free = body.slots.find((s: { available: boolean }) => s.available);
    await request(f.app.getHttpServer())
      .post('/api/bookings/appointments')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ branchId: f.ids.branchA1, serviceId, startsAt: free.startsAt, employeeId: free.employeeId })
      .expect(201);

    const otherSlot = (await slotsFor()).slots.find((s: { available: boolean; startsAt: string }) => s.available && s.startsAt !== free.startsAt);
    const res = await request(f.app.getHttpServer())
      .post('/api/bookings/appointments')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ branchId: f.ids.branchA1, serviceId, startsAt: otherSlot.startsAt, employeeId: otherSlot.employeeId })
      .expect(409);
    expect(res.body.error.code).toBe('BRANCH_CAPACITY');

    await f.prisma.branch.update({ where: { id: f.ids.branchA1 }, data: { maxConcurrentBookings: null } });
  });
});
