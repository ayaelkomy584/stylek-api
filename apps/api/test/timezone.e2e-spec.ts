import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';

/**
 * Egypt runs daylight saving again: clocks go forward on the last Friday of
 * April and back on the last Thursday of October at 24:00. Slot maths must
 * follow the IANA zone, so these cases fix real dates rather than "today + 3".
 */
describe('Branch timezone and daylight saving', () => {
  let f: Fixtures;
  let serviceId: string;
  let customerToken: string;

  // December is plain winter time (UTC+2).
  const winterDay = '2026-12-13';
  // DST starts on the last Friday of April and ends on the last Thursday of
  // October at 24:00. 2027 is used for the booking cases because a booking has
  // to be in the future; 2026 is fine for reading slots.
  const fridayBeforeDst = '2027-04-23';
  const dayBeforeDst = '2027-04-29';
  const dstStartDay = '2027-04-30';
  const dstEndDay = '2026-10-29';
  const weekAfterDstEnd = '2026-11-05';

  const slotsFor = async (date: string) => {
    const res = await request(f.app.getHttpServer())
      .get(`/api/public/branches/${f.ids.branchA1}/availability?serviceId=${serviceId}&date=${date}`)
      .expect(200);
    return res.body as {
      timezone: string;
      date: string;
      slots: { startsAt: string; localDate: string; localTime: string; available: boolean; employeeId: string }[];
    };
  };

  beforeAll(async () => {
    f = await bootApp();
    customerToken = await f.tokenFor('customer@fixture.invalid');
    const service = await f.prisma.service.findFirstOrThrow({ where: { branchId: f.ids.branchA1, nameAr: 'حلاقة ذقن' } });
    serviceId = service.id;
    const employee = await f.prisma.employee.findFirstOrThrow({ where: { branchId: f.ids.branchA1 } });
    await f.prisma.employeeService.upsert({
      where: { employeeId_serviceId: { employeeId: employee.id, serviceId } },
      update: {},
      create: { employeeId: employee.id, serviceId },
    });
    await f.prisma.booking.deleteMany({ where: { branchId: f.ids.branchA1 } });
    await f.prisma.appointmentSlot.deleteMany({ where: { branchId: f.ids.branchA1 } });
    await f.prisma.branch.update({ where: { id: f.ids.branchA1 }, data: { timezone: 'Africa/Cairo', maxConcurrentBookings: null } });
  });

  afterAll(async () => {
    await f.app.close();
  });

  it('reports the branch zone and starts the day at the opening hour', async () => {
    const body = await slotsFor(winterDay);
    expect(body.timezone).toBe('Africa/Cairo');
    expect(body.slots[0].localTime).toBe('10:00');
    // Cairo is UTC+2 in December.
    expect(body.slots[0].startsAt).toBe(`${winterDay}T08:00:00.000Z`);
  });

  it('never lets a slot slip into the next local day', async () => {
    const body = await slotsFor(winterDay);
    expect(body.slots.every((slot) => slot.localDate === winterDay)).toBe(true);
    const last = body.slots[body.slots.length - 1];
    expect(last.localTime).toBe('22:40');
    // 22:40 + 20 minutes is exactly the 23:00 close, still on the same day.
    expect(last.localDate).toBe(winterDay);
    expect(last.startsAt).toBe(`${winterDay}T20:40:00.000Z`);
    expect(body.slots.some((slot) => slot.localTime.startsWith('00:'))).toBe(false);
  });

  it('moves the same wall clock by an hour on the daylight saving start day', async () => {
    // Both days are Fridays, so the opening hour is 14:00 on each of them.
    const before = await slotsFor(fridayBeforeDst);
    const during = await slotsFor(dstStartDay);
    expect(before.slots[0].localTime).toBe('14:00');
    expect(during.slots[0].localTime).toBe('14:00');
    // +2 before the switch, +3 after it.
    expect(before.slots[0].startsAt).toBe(`${fridayBeforeDst}T12:00:00.000Z`);
    expect(during.slots[0].startsAt).toBe(`${dstStartDay}T11:00:00.000Z`);
  });

  it('moves back on the daylight saving end day', async () => {
    // The last Thursday of October is still on summer time; the Thursday after
    // it is not.
    const last = await slotsFor(dstEndDay);
    const after = await slotsFor(weekAfterDstEnd);
    expect(last.slots[0].localTime).toBe('10:00');
    expect(after.slots[0].localTime).toBe('10:00');
    expect(last.slots[0].startsAt).toBe(`${dstEndDay}T07:00:00.000Z`);
    expect(after.slots[0].startsAt).toBe(`${weekAfterDstEnd}T08:00:00.000Z`);
  });

  it('books the night before the change and reads back the branch clock', async () => {
    const body = await slotsFor(dayBeforeDst);
    const lastSlot = body.slots[body.slots.length - 1];
    const created = await request(f.app.getHttpServer())
      .post('/api/bookings/appointments')
      .set('authorization', `Bearer ${customerToken}`)
      .send({ branchId: f.ids.branchA1, serviceId, startsAt: lastSlot.startsAt, employeeId: lastSlot.employeeId })
      .expect(201);

    expect(created.body.scheduledAt).toBe(lastSlot.startsAt);

    const mine = await request(f.app.getHttpServer())
      .get('/api/bookings/mine')
      .set('authorization', `Bearer ${customerToken}`)
      .expect(200);
    const row = mine.body.find((booking: { id: string }) => booking.id === created.body.id);
    expect(row.localDate).toBe(dayBeforeDst);
    expect(row.localTime).toBe('22:40');
    expect(row.timezone).toBe('Africa/Cairo');
  });

  it('books a slot on the daylight saving start day at the right instant', async () => {
    const body = await slotsFor(dstStartDay);
    const first = body.slots.find((slot) => slot.available);
    const created = await request(f.app.getHttpServer())
      .post('/api/bookings/appointments')
      .set('authorization', `Bearer ${customerToken}`)
      .send({ branchId: f.ids.branchA1, serviceId, startsAt: first!.startsAt, employeeId: first!.employeeId })
      .expect(201);
    expect(created.body.scheduledAt).toBe(first!.startsAt);
    expect(created.body.localTime).toBe(first!.localTime);
  });
});
