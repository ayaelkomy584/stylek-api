import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';

describe('Login code (free channel)', () => {
  let f: Fixtures;
  const phone = '+201000000098';
  const other = '+201000000097';

  beforeAll(async () => {
    f = await bootApp();
    await f.prisma.otpChallenge.deleteMany({ where: { phone: { in: [phone, other] } } });
    await f.prisma.user.upsert({
      where: { phone },
      update: {},
      create: {
        phone,
        fullName: '[بيانات تجريبية] مستخدم اختبار الرمز',
        email: 'otp.test@fixture.invalid',
        phoneVerifiedAt: new Date(),
      },
    });
  });

  afterAll(async () => {
    await f.app.close();
  });

  it('returns the code through the console channel in development', async () => {
    const res = await request(f.app.getHttpServer())
      .post('/api/auth/otp/request')
      .send({ phone })
      .expect(201);
    expect(res.body.channel).toBe('console');
    expect(res.body.devCode).toMatch(/^\d{6}$/);
  });

  it('rejects a wrong code', async () => {
    await request(f.app.getHttpServer()).post('/api/auth/otp/request').send({ phone }).expect(201);
    const res = await request(f.app.getHttpServer())
      .post('/api/auth/otp/verify')
      .send({ phone, code: '000000' })
      .expect(400);
    expect(res.body.error.code).toBe('OTP_INVALID');
  });

  it('exchanges the right code for a token pair', async () => {
    const issued = await request(f.app.getHttpServer()).post('/api/auth/otp/request').send({ phone }).expect(201);
    const verified = await request(f.app.getHttpServer())
      .post('/api/auth/otp/verify')
      .send({ phone, code: issued.body.devCode })
      .expect(201);
    expect(verified.body.accessToken).toBeTruthy();
    expect(verified.body.refreshToken).toBeTruthy();

    const me = await request(f.app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${verified.body.accessToken}`)
      .expect(200);
    expect(me.body.user.phone).toBe(phone);
  });

  it('rate limits a fourth request inside the window', async () => {
    const res = await request(f.app.getHttpServer()).post('/api/auth/otp/request').send({ phone });
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('OTP_RATE_LIMITED');
  });

  it('rotates a refresh token and refuses reuse', async () => {
    await f.prisma.user.upsert({
      where: { phone: other },
      update: {},
      create: { phone: other, fullName: '[بيانات تجريبية] مستخدم دوران', email: 'rotate@fixture.invalid' },
    });
    const issued = await request(f.app.getHttpServer()).post('/api/auth/otp/request').send({ phone: other }).expect(201);
    const first = await request(f.app.getHttpServer())
      .post('/api/auth/otp/verify')
      .send({ phone: other, code: issued.body.devCode })
      .expect(201);

    const rotated = await request(f.app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: first.body.refreshToken })
      .expect(201);
    expect(rotated.body.refreshToken).not.toBe(first.body.refreshToken);

    const reuse = await request(f.app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: first.body.refreshToken })
      .expect(401);
    expect(reuse.body.error.code).toBe('AUTH_REFRESH_REUSED');
  });
});
