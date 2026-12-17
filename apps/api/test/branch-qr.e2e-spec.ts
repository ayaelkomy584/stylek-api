import request from 'supertest';
import sharp from 'sharp';
import { bootApp, type Fixtures } from './helpers';

describe('The branch QR and the ticket behind it', () => {
  let f: Fixtures;
  let serviceId: string;
  let staffToken: string;

  beforeAll(async () => {
    f = await bootApp();
    staffToken = await f.tokenFor('manager.a1@fixture.invalid');
    serviceId = (await f.prisma.service.findFirstOrThrow({ where: { branchId: f.ids.branchA1, nameAr: 'حلاقة شعر' } })).id;
    await f.prisma.queueEntry.deleteMany({ where: { branchId: f.ids.branchA1 } });
    // The page is live only for an approved business on a running subscription.
    // State it here rather than inheriting whatever an earlier suite left: a
    // page test that depends on another suite's leftovers proves nothing.
    await f.prisma.business.update({ where: { id: f.ids.businessA }, data: { status: 'approved' } });
    const plan = await f.prisma.subscriptionPlan.findFirstOrThrow({ where: { code: 'monthly' } });
    const running = await f.prisma.businessSubscription.findFirst({ where: { businessId: f.ids.businessA } });
    const trialEndsAt = new Date(Date.now() + 14 * 86_400_000);
    if (running) {
      await f.prisma.businessSubscription.update({ where: { id: running.id }, data: { status: 'trialing', trialEndsAt } });
    } else {
      await f.prisma.businessSubscription.create({
        data: { businessId: f.ids.businessA, planId: plan.id, status: 'trialing', trialEndsAt, priceLockedEgp: plan.priceEgp },
      });
    }
  });

  afterAll(async () => {
    // The tickets this suite takes are real queue rows, and another suite counts
    // them. Leave the branch as it was found.
    await f.prisma.queueEntry.deleteMany({ where: { branchId: f.ids.branchA1 } });
    await f.app.close();
  });

  it('serves a printable QR that points at the branch page', async () => {
    const res = await request(f.app.getHttpServer())
      .get(`/api/public/branches/${f.ids.branchA1}/qr.png`)
      .expect(200);
    expect(res.headers['content-type']).toContain('image/png');
    const meta = await sharp(res.body as Buffer).metadata();
    // 1024px unless asked otherwise, and square, so it prints at any size.
    expect(meta.width).toBe(1024);
    expect(meta.height).toBe(1024);
  });

  it('honours a size and refuses one that is too small', async () => {
    const big = await request(f.app.getHttpServer())
      .get(`/api/public/branches/${f.ids.branchA1}/qr.png?size=512`)
      .expect(200);
    expect((await sharp(big.body as Buffer).metadata()).width).toBe(512);
    const clamped = await request(f.app.getHttpServer())
      .get(`/api/public/branches/${f.ids.branchA1}/qr.png?size=10`)
      .expect(200);
    expect((await sharp(clamped.body as Buffer).metadata()).width).toBe(256);
  });

  it('serves the branch page the code opens, in Arabic', async () => {
    const res = await request(f.app.getHttpServer()).get(`/b/${f.ids.branchA1}`).expect(200);
    expect(res.headers['content-type']).toContain('text/html');
    const html = res.text;
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('خد تذكرة دور');
    expect(html).toContain('الخدمات والأسعار');
    expect(html).toContain('مواعيد العمل');
    expect(html).toContain('العنوان');
    expect(html).toContain('اسمك');
    expect(html).toContain('خد رقمك');
    // Guest booking exists now, so the page offers it: the button that was
    // deliberately absent is present, and it opens the booking form.
    expect(html).toContain('احجز ميعاد');
    // The two codes that used to fall through to the centre-unavailable
    // sentence carry their own words now, and the taken-number sentence sits
    // right above the button that opens the app.
    expect(html).toContain('الرقم ده عليه حساب. سجّل دخولك من التطبيق عشان تحجز.');
    expect(html).toContain('اكتب اسمك.');
  });

  it('carries the two addresses on every branch object', async () => {
    const base = 'https://stylek-api.onrender.com';
    const publicList = await request(f.app.getHttpServer()).get('/api/public/branches').expect(200);
    const publicRow = publicList.body.data.find((b: { id: string }) => b.id === f.ids.branchA1);
    expect(publicRow.publicPageUrl).toBe(`${base}/b/${f.ids.branchA1}`);
    expect(publicRow.qrImageUrl).toBe(`${base}/api/public/branches/${f.ids.branchA1}/qr.png`);

    const one = await request(f.app.getHttpServer()).get(`/api/public/branches/${f.ids.branchA1}`).expect(200);
    expect(one.body.publicPageUrl).toBe(`${base}/b/${f.ids.branchA1}`);
    expect(one.body.qrImageUrl).toBe(`${base}/api/public/branches/${f.ids.branchA1}/qr.png`);

    const staffToken = await f.tokenFor('manager.a1@fixture.invalid');
    const own = await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA1}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(own.body.publicPageUrl).toBe(`${base}/b/${f.ids.branchA1}`);
    expect(own.body.qrImageUrl).toBe(`${base}/api/public/branches/${f.ids.branchA1}/qr.png`);

    const listed = await request(f.app.getHttpServer())
      .get('/api/branches')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(listed.body.data[0].publicPageUrl).toContain('/b/');
    expect(listed.body.data[0].qrImageUrl).toContain('/qr.png');
  });

  it('answers as gone for a branch that is not available, not as a page that works', async () => {
    // A printed code can outlive the centre it points at. The page says the one
    // sentence and answers 404, so a customer is never shown an empty page that
    // still looks live.
    const res = await request(f.app.getHttpServer())
      .get('/b/00000000-0000-0000-0000-000000000000')
      .expect(404);
    expect(res.text).toContain('المركز مش متاح دلوقتي. جرّب تاني بعد شوية.');
  });

  it('refuses a QR for a branch that does not exist', async () => {
    await request(f.app.getHttpServer())
      .get('/api/public/branches/00000000-0000-0000-0000-000000000000/qr.png')
      .expect(404);
  });

  it('takes a ticket with a typed name and no account', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/public/branches/${f.ids.branchA1}/queue/ticket`)
      .send({ name: 'زيارة من الكود', serviceId })
      .expect(201);
    expect(res.body.ticketNumber).toBe(1);
    expect(res.body.ahead).toBe(0);

    // The counter sees it, with the name they typed.
    const queue = await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA1}/queue`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    const row = queue.body.entries.find((e: { ticketNumber: number }) => e.ticketNumber === 1);
    expect(row.customerName).toBe('زيارة من الكود');
    expect(row.service.nameAr).toBe('حلاقة شعر');
    // No account, no booking: the ticket is the whole record.
    expect(row.customerUserId).toBeNull();
    expect(row.bookingId).toBeNull();
  });

  it('numbers the next ticket after the one already waiting', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/public/branches/${f.ids.branchA1}/queue/ticket`)
      .send({ name: 'زيارة تانية' })
      .expect(201);
    expect(res.body.ticketNumber).toBe(2);
    expect(res.body.ahead).toBe(1);
  });

  it('refuses a ticket with no name, and a service from another branch', async () => {
    const noName = await request(f.app.getHttpServer())
      .post(`/api/public/branches/${f.ids.branchA1}/queue/ticket`)
      .send({ name: ' ' })
      .expect(400);
    // A blank or one-character name never reaches the server's own checks: the
    // validation layer refuses it first, and the page maps that code to "write
    // your name" rather than to the centre-unavailable sentence.
    expect(noName.body.error.code).toBe('VALIDATION_FAILED');

    const otherService = await f.prisma.service.findFirstOrThrow({ where: { branchId: f.ids.branchB1 } });
    const wrong = await request(f.app.getHttpServer())
      .post(`/api/public/branches/${f.ids.branchA1}/queue/ticket`)
      .send({ name: 'زيارة', serviceId: otherService.id })
      .expect(404);
    expect(wrong.body.error.code).toBe('SERVICE_NOT_FOUND');
  });
});
