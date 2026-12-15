import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';

describe('Business subscription activation price', () => {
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
});
