import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';

describe('RBAC and branch isolation', () => {
  let f: Fixtures;
  let admin: string;
  let ownerA: string;
  let managerA1: string;
  let managerB1: string;
  let employeeA1: string;
  let customer: string;

  beforeAll(async () => {
    f = await bootApp();
    admin = await f.tokenFor('admin@fixture.invalid');
    ownerA = await f.tokenFor('owner.a@fixture.invalid');
    managerA1 = await f.tokenFor('manager.a1@fixture.invalid');
    managerB1 = await f.tokenFor('manager.b1@fixture.invalid');
    employeeA1 = await f.tokenFor('employee.a1@fixture.invalid');
    customer = await f.tokenFor('customer@fixture.invalid');
  });

  afterAll(async () => {
    await f.app.close();
  });

  it('rejects a request without a token', async () => {
    await request(f.app.getHttpServer()).get('/api/businesses').expect(401);
  });

  it('rejects a malformed token', async () => {
    await request(f.app.getHttpServer())
      .get('/api/businesses')
      .set('Authorization', 'Bearer not-a-token')
      .expect(401);
  });

  it('lets a branch manager read their own branch', async () => {
    const res = await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA1}`)
      .set('Authorization', `Bearer ${managerA1}`)
      .expect(200);
    expect(res.body.id).toBe(f.ids.branchA1);
  });

  it('refuses the same manager a sibling branch in the same business', async () => {
    const res = await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA2}`)
      .set('Authorization', `Bearer ${managerA1}`)
      .expect(403);
    expect(res.body.error.code).toBe('BRANCH_FORBIDDEN');
  });

  it('refuses the same manager a branch of another business', async () => {
    const res = await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchB1}`)
      .set('Authorization', `Bearer ${managerA1}`)
      .expect(403);
    expect(res.body.error.code).toBe('BRANCH_FORBIDDEN');
  });

  it('keeps the other business manager out too', async () => {
    await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA1}`)
      .set('Authorization', `Bearer ${managerB1}`)
      .expect(403);
  });

  it('lists only the branches inside the scope', async () => {
    const managerRes = await request(f.app.getHttpServer())
      .get('/api/branches')
      .set('Authorization', `Bearer ${managerA1}`)
      .expect(200);
    expect(managerRes.body.data.map((b: { id: string }) => b.id)).toEqual([f.ids.branchA1]);

    const ownerRes = await request(f.app.getHttpServer())
      .get('/api/branches')
      .set('Authorization', `Bearer ${ownerA}`)
      .expect(200);
    const ownerBranchIds = ownerRes.body.data.map((b: { id: string }) => b.id);
    expect(ownerBranchIds).toEqual(expect.arrayContaining([f.ids.branchA1, f.ids.branchA2]));
    expect(ownerBranchIds).not.toContain(f.ids.branchB1);
    for (const branch of ownerRes.body.data) {
      expect(branch.businessId).toBe(f.ids.businessA);
    }

    const adminRes = await request(f.app.getHttpServer())
      .get('/api/branches')
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
    expect(adminRes.body.total).toBeGreaterThanOrEqual(3);
  });

  it('denies a permission the role does not hold', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/branches/${f.ids.branchA1}/services`)
      .set('Authorization', `Bearer ${employeeA1}`)
      .send({ nameAr: 'خدمة غير مصرح بها', durationMinutes: 30 })
      .expect(403);
    expect(res.body.error.code).toBe('PERMISSION_DENIED');
  });

  it('denies business listing to a customer', async () => {
    const res = await request(f.app.getHttpServer())
      .get('/api/businesses')
      .set('Authorization', `Bearer ${customer}`)
      .expect(403);
    expect(res.body.error.code).toBe('PERMISSION_DENIED');
  });

  it('limits platform-only endpoints to platform staff', async () => {
    const res = await request(f.app.getHttpServer())
      .get('/api/users')
      .set('Authorization', `Bearer ${ownerA}`)
      .expect(403);
    expect(res.body.error.code).toBe('PERMISSION_DENIED');

    await request(f.app.getHttpServer())
      .get('/api/users')
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
  });

  it('rejects a negative price and an unknown field', async () => {
    const negative = await request(f.app.getHttpServer())
      .post(`/api/branches/${f.ids.branchA1}/services`)
      .set('Authorization', `Bearer ${managerA1}`)
      .send({ nameAr: 'حلاقة', durationMinutes: 30, priceEgp: -5 })
      .expect(400);
    expect(negative.body.error.code).toBe('VALIDATION_FAILED');

    const unknown = await request(f.app.getHttpServer())
      .post(`/api/branches/${f.ids.branchA1}/services`)
      .set('Authorization', `Bearer ${managerA1}`)
      .send({ nameAr: 'حلاقة', durationMinutes: 30, businessId: f.ids.businessB })
      .expect(400);
    expect(unknown.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('lets a branch manager create a service inside their branch', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/branches/${f.ids.branchA1}/services`)
      .set('Authorization', `Bearer ${managerA1}`)
      .send({ nameAr: 'حلاقة أطفال', durationMinutes: 25, priceEgp: 60 })
      .expect(201);
    expect(res.body.branchId).toBe(f.ids.branchA1);
    expect(res.body.businessId).toBe(f.ids.businessA);
  });
});
