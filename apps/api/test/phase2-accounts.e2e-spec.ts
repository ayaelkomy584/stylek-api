import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';

describe('Phase 2 accounts', () => {
  let f: Fixtures;
  const phone = '+201000000071';
  const newPhone = '+201000000072';

  beforeAll(async () => {
    f = await bootApp();
    await f.prisma.otpChallenge.deleteMany({ where: { phone: { in: [phone, newPhone] } } });
    await f.prisma.user.deleteMany({ where: { phone: { in: [phone, newPhone] } } });
  });

  afterAll(async () => {
    await f.prisma.userRole.deleteMany({ where: { user: { phone: { in: [phone, newPhone] } } } });
    await f.prisma.otpChallenge.deleteMany({ where: { phone: { in: [phone, newPhone] } } });
    await f.prisma.user.deleteMany({ where: { phone: { in: [phone, newPhone] } } });
    await f.app.close();
  });

  it('refuses signup on a phone that already has an account', async () => {
    const res = await request(f.app.getHttpServer())
      .post('/api/auth/register/request')
      .send({ phone: '+201000000002', email: 'taken.phone@fixture.invalid' })
      .expect(409);
    expect(res.body.error.code).toBe('PHONE_TAKEN');
  });

  it('signs a new person up with a code and gives them the customer role', async () => {
    const issued = await request(f.app.getHttpServer())
      .post('/api/auth/register/request')
      .send({ phone, email: 'new.signup@fixture.invalid', accountType: 'customer' })
      .expect(201);
    expect(issued.body.devCode).toMatch(/^\d{6}$/);

    const wrong = await request(f.app.getHttpServer())
      .post('/api/auth/register/verify')
      .send({ phone, code: '000000', firstName: '[بيانات تجريبية]', lastName: 'مستخدم جديد' })
      .expect(400);
    expect(wrong.body.error.code).toBe('OTP_INVALID');

    const created = await request(f.app.getHttpServer())
      .post('/api/auth/register/verify')
      .send({
        phone,
        code: issued.body.devCode,
        firstName: '[بيانات تجريبية]',
        lastName: 'مستخدم جديد',
        gender: 'unspecified',
      })
      .expect(201);
    expect(created.body.accessToken).toBeTruthy();

    const me = await request(f.app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${created.body.accessToken}`)
      .expect(200);
    expect(me.body.user.phone).toBe(phone);
    expect(me.body.roles.map((r: { roleCode: string }) => r.roleCode)).toContain('customer');
    expect(me.body.permissions).toEqual([]);
  });

  it('lets the new account update its profile', async () => {
    const user = await f.prisma.user.findUniqueOrThrow({ where: { phone } });
    const token = (await request(f.app.getHttpServer()).post('/api/auth/dev-token').send({ userId: user.id }).expect(201))
      .body.accessToken;
    const res = await request(f.app.getHttpServer())
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ fullName: '[بيانات تجريبية] اسم معدل' })
      .expect(200);
    expect(res.body.fullName).toBe('[بيانات تجريبية] اسم معدل');
  });

  it('moves the account to a new phone only after verifying it', async () => {
    const user = await f.prisma.user.findUniqueOrThrow({ where: { phone } });
    const token = (await request(f.app.getHttpServer()).post('/api/auth/dev-token').send({ userId: user.id }).expect(201))
      .body.accessToken;

    const taken = await request(f.app.getHttpServer())
      .post('/api/users/me/phone/request')
      .set('Authorization', `Bearer ${token}`)
      .send({ phone: '+201000000002' })
      .expect(409);
    expect(taken.body.error.code).toBe('PHONE_TAKEN');

    const issued = await request(f.app.getHttpServer())
      .post('/api/users/me/phone/request')
      .set('Authorization', `Bearer ${token}`)
      .send({ phone: newPhone })
      .expect(201);

    const changed = await request(f.app.getHttpServer())
      .post('/api/users/me/phone/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ phone: newPhone, code: issued.body.devCode })
      .expect(201);
    expect(changed.body.phone).toBe(newPhone);

    await request(f.app.getHttpServer()).post('/api/auth/otp/request').send({ phone }).expect(404);
    await request(f.app.getHttpServer()).post('/api/auth/otp/request').send({ phone: newPhone }).expect(201);
  });
});
