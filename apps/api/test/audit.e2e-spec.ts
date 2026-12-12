import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';

describe('Audit trail', () => {
  let f: Fixtures;
  let ownerA: string;
  let admin: string;

  beforeAll(async () => {
    f = await bootApp();
    await f.prisma.branch.deleteMany({ where: { nameAr: { contains: 'فرع اختبار التدقيق' } } });
    ownerA = await f.tokenFor('owner.a@fixture.invalid');
    admin = await f.tokenFor('admin@fixture.invalid');
  });

  afterAll(async () => {
    await f.app.close();
  });

  it('writes one audit row for a branch creation, with actor and branch', async () => {
    const created = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/branches`)
      .set('Authorization', `Bearer ${ownerA}`)
      .send({
        nameAr: '[بيانات تجريبية] فرع اختبار التدقيق',
        phone: '+205000000099',
        governorate: 'الدقهلية',
        city: 'بلقاس',
        addressLine: 'شارع الاختبار',
      })
      .expect(201);

    const rows = await f.prisma.auditLog.findMany({
      where: { entityType: 'branch', entityId: created.body.id },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].action).toBe('branch.create');
    expect(rows[0].branchId).toBe(created.body.id);
    expect(rows[0].businessId).toBe(f.ids.businessA);
    expect(rows[0].actorUserId).toBeTruthy();
  });

  it('exposes the trail to platform staff', async () => {
    const res = await request(f.app.getHttpServer())
      .get('/api/platform/audit-logs?limit=5')
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
    expect(res.body.total).toBeGreaterThan(0);
    expect(res.body.data[0]).toHaveProperty('action');
  });

  it('exposes the branch trail only inside the branch scope', async () => {
    const managerB1 = await f.tokenFor('manager.b1@fixture.invalid');
    await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA1}/audit-logs`)
      .set('Authorization', `Bearer ${managerB1}`)
      .expect(403);

    const managerA1 = await f.tokenFor('manager.a1@fixture.invalid');
    await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA1}/audit-logs`)
      .set('Authorization', `Bearer ${managerA1}`)
      .expect(200);
  });
});
