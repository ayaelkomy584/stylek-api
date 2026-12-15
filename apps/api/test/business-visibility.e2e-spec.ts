import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';

/**
 * A branch employee works at one branch of one business. He may read that
 * business and that branch, and nothing else: no other business, no sibling
 * branch, and none of the business-wide rights a business role carries.
 */
describe('What a branch employee may see', () => {
  let f: Fixtures;
  let employee: string;
  let ownerA: string;

  beforeAll(async () => {
    f = await bootApp();
    employee = await f.tokenFor('employee.a1@fixture.invalid');
    ownerA = await f.tokenFor('owner.a@fixture.invalid');
  });

  afterAll(async () => {
    await f.app.close();
  });

  it('reads the business he works for', async () => {
    const res = await request(f.app.getHttpServer())
      .get(`/api/businesses/${f.ids.businessA}`)
      .set('Authorization', `Bearer ${employee}`)
      .expect(200);
    expect(res.body.id).toBe(f.ids.businessA);
  });

  it('sees only his own branch inside that business', async () => {
    const res = await request(f.app.getHttpServer())
      .get(`/api/businesses/${f.ids.businessA}`)
      .set('Authorization', `Bearer ${employee}`)
      .expect(200);
    const ids = (res.body.branches as { id: string }[]).map((b) => b.id).sort();
    expect(ids).toEqual([f.ids.branchA1]);
    expect(ids).not.toContain(f.ids.branchA2);
  });

  it('lists the branches of his business, only his own', async () => {
    const res = await request(f.app.getHttpServer())
      .get(`/api/businesses/${f.ids.businessA}/branches`)
      .set('Authorization', `Bearer ${employee}`)
      .expect(200);
    const ids = (res.body.data as { id: string; businessId: string }[]).map((b) => b.id);
    expect(ids).toEqual([f.ids.branchA1]);
    expect(res.body.data.every((b: { businessId: string }) => b.businessId === f.ids.businessA)).toBe(true);
  });

  it('is still refused another business', async () => {
    const res = await request(f.app.getHttpServer())
      .get(`/api/businesses/${f.ids.businessB}`)
      .set('Authorization', `Bearer ${employee}`)
      .expect(403);
    expect(res.body.error.code).toBe('BUSINESS_FORBIDDEN');
  });

  it('is still refused the branches of another business', async () => {
    const res = await request(f.app.getHttpServer())
      .get(`/api/businesses/${f.ids.businessB}/branches`)
      .set('Authorization', `Bearer ${employee}`)
      .expect(403);
    expect(res.body.error.code).toBe('BUSINESS_FORBIDDEN');
  });

  it('is still refused another business branch by id', async () => {
    const res = await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchB1}`)
      .set('Authorization', `Bearer ${employee}`)
      .expect(403);
    expect(res.body.error.code).toBe('BRANCH_FORBIDDEN');
  });

  it('gained no write on the business', async () => {
    const res = await request(f.app.getHttpServer())
      .patch(`/api/businesses/${f.ids.businessA}`)
      .set('Authorization', `Bearer ${employee}`)
      .send({ nameAr: 'اسم جديد' })
      .expect(403);
    expect(res.body.error.code).toBe('PERMISSION_DENIED');
  });

  it('gained no access to the private ID card', async () => {
    const res = await request(f.app.getHttpServer())
      .get(`/api/businesses/${f.ids.businessA}/id-card`)
      .set('Authorization', `Bearer ${employee}`)
      .expect(403);
    expect(res.body.error.code).toBe('PERMISSION_DENIED');
  });

  it('did not narrow the owner: he still sees both branches', async () => {
    const res = await request(f.app.getHttpServer())
      .get(`/api/businesses/${f.ids.businessA}`)
      .set('Authorization', `Bearer ${ownerA}`)
      .expect(200);
    const ids = (res.body.branches as { id: string }[]).map((b) => b.id).sort();
    expect(ids).toEqual([f.ids.branchA1, f.ids.branchA2].sort());
  });
});
