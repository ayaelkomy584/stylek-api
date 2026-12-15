import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';

describe('Platform admin write contracts', () => {
  let fx: Fixtures;
  let authorization: string;
  let actorId: string;

  beforeAll(async () => {
    fx = await bootApp();
    const http = fx.app.getHttpServer();
    const phone = '+201000000001';
    const issued = await request(http).post('/api/auth/otp/request').send({ phone }).expect(201);
    const session = await request(http).post('/api/auth/otp/verify').send({ phone, code: issued.body.devCode }).expect(201);
    authorization = `Bearer ${session.body.accessToken}`;
    const me = await request(http).get('/api/auth/me').set('Authorization', authorization).expect(200);
    actorId = me.body.user.id;
  });
  afterAll(async () => { await fx?.app.close(); });

  it.each([
    ['no end date', null, 199],
    ['future end date', new Date('2099-01-01T00:00:00Z'), 199],
    ['past end date', new Date('2000-01-01T00:00:00Z'), 299],
  ] as const)('locks the catalog price for %s on initial and repeat activation', async (_label, launchEndsAt, expected) => {
    const http = fx.app.getHttpServer();
    const tag = `test-${randomUUID().slice(0, 16)}`;
    const plan = await fx.prisma.subscriptionPlan.create({
      data: { code: tag, nameAr: tag, durationMonths: 1, priceEgp: 299, launchPriceEgp: 199, launchEndsAt },
    });
    try {
      const business = await fx.prisma.business.create({ data: { nameAr: tag, phone: '+201000000099', ownerUserId: actorId } });
      try {
        const result = await request(http).get('/api/subscription-plans').expect(200);
        const quote = result.body.find((row: { code: string }) => row.code === tag);
        expect(quote.payablePriceEgp).toBe(expected);
        for (const paymentReference of [`${tag}-1`, `${tag}-2`]) {
          const receipt = await request(http).post(`/api/platform/businesses/${business.id}/subscription/activate`)
            .set('Authorization', authorization).send({ planCode: tag, paymentRoute: 'cash', paymentReference }).expect(201);
          expect(receipt.body.priceLockedEgp).toBe(quote.payablePriceEgp);
          const saved = await fx.prisma.businessSubscription.findFirstOrThrow({ where: { businessId: business.id, paymentReference } });
          expect(Number(saved.priceLockedEgp)).toBe(quote.payablePriceEgp);
        }
      } finally {
        await fx.prisma.business.delete({ where: { id: business.id } });
        await fx.prisma.auditLog.deleteMany({ where: { entityId: business.id, action: 'business.subscription.activate' } });
      }
    } finally {
      await fx.prisma.subscriptionPlan.delete({ where: { id: plan.id } });
    }
  });

  it('refuses repeats, historical references and cross-business reuse without extending twice', async () => {
    const http = fx.app.getHttpServer();
    const tag = `test-${randomUUID().slice(0, 16)}`;
    const makeBusiness = () => fx.prisma.business.create({ data: { nameAr: tag, phone: '+201000000099', ownerUserId: actorId } });
    const [a, b] = await Promise.all([makeBusiness(), makeBusiness()]);
    const activate = (id: string, paymentReference: string) => request(http)
      .post(`/api/platform/businesses/${id}/subscription/activate`).set('Authorization', authorization)
      .send({ planCode: 'monthly', paymentRoute: 'cash', paymentReference });
    const subscription = () => fx.prisma.businessSubscription.findFirstOrThrow({ where: { businessId: a.id } });
    const ids = [a.id, b.id];
    try {
      const first = `${tag}-first`;
      const results = await Promise.all([activate(a.id, first), activate(a.id, ` ${first} `)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(results.find((r) => r.status === 409)?.body.error.code).toBe('PAYMENT_REFERENCE_ALREADY_USED');
      const initial = await subscription();
      const success = results.find((r) => r.status === 201);
      expect(initial.endsAt?.toISOString()).toBe(success?.body.endsAt);
      const sameAgain = await activate(a.id, first).expect(409);
      expect(sameAgain.body.error.code).toBe('PAYMENT_REFERENCE_ALREADY_USED');
      expect((await subscription()).endsAt).toEqual(initial.endsAt);
      await activate(a.id, `${tag}-second`).expect(201);
      const renewed = await subscription();
      expect(renewed.endsAt?.getTime()).toBeGreaterThan(initial.endsAt!.getTime());
      await activate(a.id, first).expect(409);
      await activate(b.id, first).expect(409);
      expect((await subscription()).endsAt).toEqual(renewed.endsAt);
      expect(await fx.prisma.businessSubscription.count({ where: { businessId: b.id } })).toBe(0);
      expect(await fx.prisma.auditLog.count({ where: { entityId: { in: ids }, action: 'business.subscription.activate' } })).toBe(2);
    } finally {
      await fx.prisma.business.deleteMany({ where: { id: { in: ids } } });
      await fx.prisma.auditLog.deleteMany({ where: { entityId: { in: ids }, action: 'business.subscription.activate' } });
    }
  });

  it('finishes a called queue row when its booking completes and estimates only waiting tickets', async () => {
    const http = fx.app.getHttpServer();
    const branchId = fx.ids.branchA1;
    const qPath = `/api/branches/${branchId}/queue`;
    const [short, long] = await fx.prisma.service.findMany({ where: { branchId, isActive: true }, orderBy: { durationMinutes: 'asc' } })
      .then(rows => [rows[0], rows[rows.length - 1]]);
    expect(short.durationMinutes).toBeLessThan(long.durationMinutes);
    const ids: string[] = [];
    const entryIds: string[] = [];
    const walkIn = async (serviceId: string) => {
      const r = await request(http).post(`${qPath}/walk-in`).set('Authorization', authorization)
        .send({ serviceId, name: 'TEST queue completion' }).expect(201);
      ids.push(r.body.booking.id);
      entryIds.push(r.body.queueEntry.id);
      return r.body;
    };
    const queue = () => request(http).get(qPath).set('Authorization', authorization).expect(200);
    try {
      const baseline = (await queue()).body;
      expect(baseline.waiting).toBe(0);
      const first = await walkIn(long.id);
      const second = await walkIn(short.id);
      const waiting = (await queue()).body;
      expect(waiting.waiting).toBe(2);
      expect(waiting.estimatedWaitMinutes).toBe(short.durationMinutes + long.durationMinutes);
      const called = await request(http).post(`${qPath}/next`).set('Authorization', authorization).expect(201);
      expect(called.body.id).toBe(first.queueEntry.id);
      expect(called.body.status).toBe('called');
      await request(http).post(`/api/bookings/${first.booking.id}/start`).set('Authorization', authorization).expect(201);
      const completed = await request(http).post(`/api/bookings/${first.booking.id}/complete`).set('Authorization', authorization).expect(201);
      expect(completed.body.status).toBe('completed');
      expect(completed.body.queueEntry.status).toBe('done');
      expect((await fx.prisma.queueEntry.findUniqueOrThrow({ where: { id: first.queueEntry.id } })).status).toBe('done');
      const after = (await queue()).body;
      expect(after.waiting).toBe(1);
      expect(after.estimatedWaitMinutes).toBe(short.durationMinutes);
      // Older rows may still store a stale waiting state. Don't count or re-call one.
      await fx.prisma.queueEntry.update({ where: { id: first.queueEntry.id }, data: { status: 'waiting' } });
      const legacy = (await queue()).body;
      expect(legacy.entries.find((e: { id: string }) => e.id === first.queueEntry.id).status).toBe('done');
      expect(legacy.waiting).toBe(1);
      const next = await request(http).post(`${qPath}/next`).set('Authorization', authorization).expect(201);
      expect(next.body.id).toBe(second.queueEntry.id);
      expect((await queue()).body.waiting).toBe(0);
    } finally {
      await fx.prisma.queueEntry.deleteMany({ where: { id: { in: entryIds } } });
      await fx.prisma.booking.deleteMany({ where: { id: { in: ids } } });
      await fx.prisma.auditLog.deleteMany({ where: { entityId: { in: [...ids, ...entryIds] } } });
    }
  });
});
