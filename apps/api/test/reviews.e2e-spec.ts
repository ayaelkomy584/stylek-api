import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';

describe('Reviews', () => {
  let f: Fixtures;
  let customerToken: string;
  let otherCustomerToken: string;
  let adminToken: string;
  let customerId: string;
  let completedBookingId: string;
  let pendingBookingId: string;
  let reviewId: string;

  beforeAll(async () => {
    f = await bootApp();
    customerToken = await f.tokenFor('customer@fixture.invalid');
    adminToken = await f.tokenFor('admin@fixture.invalid');
    const customer = await f.prisma.user.findFirstOrThrow({ where: { email: 'customer@fixture.invalid' } });
    customerId = customer.id;

    const other = await f.prisma.user.upsert({
      where: { phone: '+201000000096' },
      update: {},
      create: { phone: '+201000000096', fullName: '[بيانات تجريبية] عميل آخر', email: 'reviewer2@fixture.invalid' },
    });
    otherCustomerToken = (
      await request(f.app.getHttpServer()).post('/api/auth/dev-token').send({ userId: other.id }).expect(201)
    ).body.accessToken;

    const service = await f.prisma.service.findFirstOrThrow({ where: { branchId: f.ids.branchA1 } });
    await f.prisma.review.deleteMany({ where: { branchId: f.ids.branchA1 } });

    const completed = await f.prisma.booking.create({
      data: {
        businessId: f.ids.businessA,
        branchId: f.ids.branchA1,
        customerUserId: customerId,
        serviceId: service.id,
        type: 'appointment',
        status: 'completed',
      },
    });
    completedBookingId = completed.id;

    const pending = await f.prisma.booking.create({
      data: {
        businessId: f.ids.businessA,
        branchId: f.ids.branchA1,
        customerUserId: customerId,
        serviceId: service.id,
        type: 'appointment',
        status: 'pending',
      },
    });
    pendingBookingId = pending.id;
  });

  afterAll(async () => {
    await f.prisma.review.deleteMany({ where: { bookingId: { in: [completedBookingId, pendingBookingId] } } });
    await f.prisma.booking.deleteMany({ where: { id: { in: [completedBookingId, pendingBookingId] } } });
    await f.app.close();
  });

  it('refuses a review before the service is completed', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/bookings/${pendingBookingId}/review`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ rating: 5 })
      .expect(400);
    expect(res.body.error.code).toBe('BOOKING_NOT_COMPLETED');
  });

  it('refuses a review on someone else booking', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/bookings/${completedBookingId}/review`)
      .set('Authorization', `Bearer ${otherCustomerToken}`)
      .send({ rating: 4 })
      .expect(403);
    expect(res.body.error.code).toBe('BOOKING_NOT_YOURS');
  });

  it('rejects a rating outside 1 to 5', async () => {
    await request(f.app.getHttpServer())
      .post(`/api/bookings/${completedBookingId}/review`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ rating: 6 })
      .expect(400);
  });

  it('accepts one review and updates the stored branch average', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/bookings/${completedBookingId}/review`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ rating: 4, comment: 'خدمة جيدة' })
      .expect(201);
    reviewId = res.body.review.id;
    expect(res.body.branchRating.average).toBe('4');
    expect(res.body.branchRating.count).toBe(1);

    const branch = await f.prisma.branch.findUniqueOrThrow({ where: { id: f.ids.branchA1 } });
    expect(branch.ratingAverage?.toString()).toBe('4');
    expect(branch.ratingCount).toBe(1);
  });

  it('refuses a second review for the same booking', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/bookings/${completedBookingId}/review`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ rating: 1 })
      .expect(409);
    expect(res.body.error.code).toBe('REVIEW_EXISTS');
  });

  it('hides a comment without deleting it and recomputes the average', async () => {
    const res = await request(f.app.getHttpServer())
      .patch(`/api/reviews/${reviewId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'hidden', reason: 'محتوى غير لائق' })
      .expect(200);
    expect(res.body.review.status).toBe('hidden');
    expect(res.body.branchRating.count).toBe(0);

    const row = await f.prisma.review.findUniqueOrThrow({ where: { id: reviewId } });
    expect(row.status).toBe('hidden');
    expect(row.rating).toBe(4);
  });
});
