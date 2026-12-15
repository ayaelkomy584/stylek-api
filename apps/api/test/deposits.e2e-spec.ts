import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';

/** The branch is closed on some weekdays, so the test walks forward to a day that has slots. */
const dayOffset = (days: number): string => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

describe('Phase 5 deposit instructions', () => {
  let f: Fixtures;
  let customerToken: string;
  let staffToken: string;
  let ownerToken: string;
  let serviceId: string;
  let branchPhone: string;
  let date = dayOffset(3);

  beforeAll(async () => {
    f = await bootApp();
    customerToken = await f.tokenFor('customer@fixture.invalid');
    staffToken = await f.tokenFor('manager.a1@fixture.invalid');
    ownerToken = await f.tokenFor('owner.a@fixture.invalid');

    const service = await f.prisma.service.findFirstOrThrow({ where: { branchId: f.ids.branchA1, nameAr: 'حلاقة شعر' } });
    serviceId = service.id;
    const branch = await f.prisma.branch.findUniqueOrThrow({ where: { id: f.ids.branchA1 } });
    branchPhone = branch.phone.replace(/[^\d]/g, '');

    await f.prisma.booking.deleteMany({ where: { branchId: f.ids.branchA1 } });
    await f.prisma.queueEntry.deleteMany({ where: { branchId: f.ids.branchA1 } });
    await f.prisma.appointmentSlot.deleteMany({ where: { branchId: f.ids.branchA1 } });
    await f.prisma.branchPaymentDetail.deleteMany({ where: { branchId: f.ids.branchA1 } });
    await f.prisma.branch.update({ where: { id: f.ids.branchA1 }, data: { maxConcurrentBookings: null, pendingHoldMinutes: 15 } });
  });

  afterAll(async () => {
    await f.prisma.service.update({ where: { id: serviceId }, data: { depositType: 'none', depositValue: null } });
    await f.app.close();
  });

  const firstSlot = async () => {
    for (let offset = 3; offset <= 9; offset += 1) {
      const day = dayOffset(offset);
      const res = await request(f.app.getHttpServer())
        .get(`/api/public/branches/${f.ids.branchA1}/availability?serviceId=${serviceId}&date=${day}`)
        .expect(200);
      const free = res.body.slots.find((s: { available: boolean }) => s.available);
      if (free) {
        date = day;
        return free;
      }
    }
    throw new Error('no free slot in the next week');
  };

  const book = async (startsAt: string, key: string) =>
    request(f.app.getHttpServer())
      .post('/api/bookings/appointments')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ branchId: f.ids.branchA1, serviceId, startsAt, idempotencyKey: key })
      .expect(201);

  it('keeps the receiving details of a branch and exposes them publicly, display only', async () => {
    await request(f.app.getHttpServer())
      .post(`/api/branches/${f.ids.branchA1}/payment-details`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ channel: 'vodafone_cash', label: 'فودافون كاش', accountValue: '01012345678', holderName: '[بيانات تجريبية] أحمد' })
      .expect(201);

    const publicList = await request(f.app.getHttpServer())
      .get(`/api/public/branches/${f.ids.branchA1}/payment-details`)
      .expect(200);
    expect(publicList.body.channels.length).toBe(1);
    expect(publicList.body.channels[0].accountValue).toBe('01012345678');
    expect(publicList.body.notice).toContain('مش طرف في العملية');
  });

  it('a customer cannot read or change a branch receiving detail', async () => {
    await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA1}/payment-details`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
  });

  it('creates a deposit-pending booking with the amount and a WhatsApp and call link', async () => {
    await f.prisma.service.update({ where: { id: serviceId }, data: { depositType: 'fixed', depositValue: 50 } });
    const slot = await firstSlot();
    const res = await book(slot.startsAt, 'deposit-case-1');
    expect(res.body.status).toBe('deposit_pending');
    expect(Number(res.body.depositAmount)).toBe(50);

    const info = await request(f.app.getHttpServer())
      .get(`/api/bookings/${res.body.id}/deposit`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(info.body.amount).toBe(50);
    expect(info.body.notice).toContain('مش بيستلم ولا يحتفظ ولا يرد أي مبالغ');
    // The WhatsApp thread goes to the branch phone, not to the receiving account.
    expect(info.body.whatsappUrl).toContain(`wa.me/${branchPhone}`);
    expect(info.body.whatsappUrl).toContain(encodeURIComponent(info.body.reference).slice(0, 4));
    expect(info.body.callUrl).toBe(`tel:+${branchPhone}`);
    expect(info.body.channels.length).toBe(1);
  });

  it('takes a percentage deposit from the service price', async () => {
    await f.prisma.service.update({ where: { id: serviceId }, data: { depositType: 'percent', depositValue: 25 } });
    const slot = await firstSlot();
    const res = await book(slot.startsAt, 'deposit-case-2');
    // حلاقة شعر is 80.00 EGP in the fixtures, so a quarter is 20.
    expect(Number(res.body.depositAmount)).toBe(20);
    await f.prisma.service.update({ where: { id: serviceId }, data: { depositType: 'fixed', depositValue: 50 } });
  });

  it('confirms only after the branch says the deposit arrived', async () => {
    const slot = await firstSlot();
    const created = await book(slot.startsAt, 'deposit-case-3');
    const id = created.body.id;

    const claimed = await request(f.app.getHttpServer())
      .post(`/api/bookings/${id}/deposit-sent`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(201);
    expect(claimed.body.depositStatus).toBe('transfer_claimed');
    expect(claimed.body.status).toBe('deposit_pending');

    const received = await request(f.app.getHttpServer())
      .post(`/api/bookings/${id}/deposit-received`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(201);
    expect(received.body.depositStatus).toBe('received');
    expect(received.body.status).toBe('confirmed');

    // A second confirmation is refused, not silently repeated.
    await request(f.app.getHttpServer())
      .post(`/api/bookings/${id}/deposit-received`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(409);
  });

  it('refuses the customer confirming their own deposit', async () => {
    const slot = await firstSlot();
    const created = await book(slot.startsAt, 'deposit-case-4');
    await request(f.app.getHttpServer())
      .post(`/api/bookings/${created.body.id}/deposit-received`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
  });

  it('lapses the booking and frees the slot when the deposit never arrived', async () => {
    // Earlier cases leave deposit-pending bookings behind; clear them so the slot this
    // test watches is blocked only by its own booking.
    await f.prisma.booking.updateMany({ where: { branchId: f.ids.branchA1, status: 'deposit_pending' }, data: { status: 'expired' } });
    await f.prisma.appointmentSlot.updateMany({ where: { branchId: f.ids.branchA1 }, data: { bookedCount: 0 } });
    const slot = await firstSlot();
    const created = await book(slot.startsAt, 'deposit-case-5');
    // This test is about capacity, so it must first know the booking exists and
    // which employee holds the slot. Without these two lines a rejected booking
    // reads as a freed slot, which is the opposite of what it means.
    expect(created.status).toBe(201);
    expect(created.body.id).toBeTruthy();
    expect(created.body.employeeId).toBeTruthy();
    const id = created.body.id;
    const holder = created.body.employeeId;

    const after = await request(f.app.getHttpServer())
      .get(`/api/public/branches/${f.ids.branchA1}/availability?serviceId=${serviceId}&date=${date}`)
      .expect(200);
    expect(
      after.body.slots.find((s: { startsAt: string; employeeId: string }) => s.startsAt === slot.startsAt && s.employeeId === holder)
        .available,
    ).toBe(false);

    const lapsed = await request(f.app.getHttpServer())
      .post(`/api/bookings/${id}/deposit-not-received`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ reason: 'لم يصل التحويل' })
      .expect(201);
    expect(lapsed.body.status).toBe('expired');
    expect(lapsed.body.depositStatus).toBe('not_received');

    const freed = await request(f.app.getHttpServer())
      .get(`/api/public/branches/${f.ids.branchA1}/availability?serviceId=${serviceId}&date=${date}`)
      .expect(200);
    expect(
      freed.body.slots.find((s: { startsAt: string; employeeId: string }) => s.startsAt === slot.startsAt && s.employeeId === holder)
        .available,
    ).toBe(true);
  });
});
