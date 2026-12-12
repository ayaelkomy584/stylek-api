import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';

describe('Phase 2 staff and branch scoping', () => {
  let f: Fixtures;
  let ownerToken: string;
  let branchManagerToken: string;
  let delegateToken: string;
  let delegateId: string;
  let newcomerToken: string;
  let newcomerId: string;
  let grantId: string;

  beforeAll(async () => {
    f = await bootApp();
    const delegate = await f.prisma.user.upsert({
      where: { phone: '+201000000081' },
      update: {},
      create: { phone: '+201000000081', fullName: '[بيانات تجريبية] مدير مفوض', email: 'delegate@fixture.invalid' },
    });
    const newcomer = await f.prisma.user.upsert({
      where: { phone: '+201000000082' },
      update: {},
      create: { phone: '+201000000082', fullName: '[بيانات تجريبية] موظف جديد', email: 'newcomer@fixture.invalid' },
    });
    delegateId = delegate.id;
    newcomerId = newcomer.id;

    const tokenFor = async (id: string) =>
      (await request(f.app.getHttpServer()).post('/api/auth/dev-token').send({ userId: id }).expect(201)).body.accessToken;

    ownerToken = await f.tokenFor('owner.a@fixture.invalid');
    branchManagerToken = await f.tokenFor('manager.a1@fixture.invalid');
    delegateToken = await tokenFor(delegateId);
    newcomerToken = await tokenFor(newcomerId);
  });

  afterAll(async () => {
    await f.prisma.userRole.deleteMany({ where: { user: { phone: { in: ['+201000000081', '+201000000082'] } } } });
    await f.app.close();
  });

  it('lets the owner make a delegated manager for one branch', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/staff`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: delegateId, roleCode: 'delegated_manager', branchId: f.ids.branchA1 })
      .expect(201);
    expect(res.body.roleCode).toBe('delegated_manager');
    expect(res.body.branchId).toBe(f.ids.branchA1);

    const scoped = await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA1}`)
      .set('Authorization', `Bearer ${delegateToken}`)
      .expect(200);
    expect(scoped.body.id).toBe(f.ids.branchA1);

    await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA2}`)
      .set('Authorization', `Bearer ${delegateToken}`)
      .expect(403);
  });

  it('stops a branch manager from adding staff', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/staff`)
      .set('Authorization', `Bearer ${branchManagerToken}`)
      .send({ userId: newcomerId, roleCode: 'employee', branchId: f.ids.branchA1 })
      .expect(403);
    expect(res.body.error.code).toBe('PERMISSION_DENIED');
  });

  it('lets the delegated manager add an employee only inside their branch', async () => {
    const outside = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/staff`)
      .set('Authorization', `Bearer ${delegateToken}`)
      .send({ userId: newcomerId, roleCode: 'employee', branchId: f.ids.branchA2 })
      .expect(403);
    expect(outside.body.error.code).toBe('BRANCH_FORBIDDEN');

    const inside = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/staff`)
      .set('Authorization', `Bearer ${delegateToken}`)
      .send({ userId: newcomerId, roleCode: 'employee', branchId: f.ids.branchA1 })
      .expect(201);
    grantId = inside.body.id;

    await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA1}`)
      .set('Authorization', `Bearer ${newcomerToken}`)
      .expect(200);
  });

  it('refuses to grant the owner role or a platform role', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/staff`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: newcomerId, roleCode: 'business_owner' })
      .expect(400);
    expect(res.body.error.code).toBe('ROLE_NOT_ASSIGNABLE');

    await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/staff`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: newcomerId, roleCode: 'platform_admin' })
      .expect(400);
  });

  it('refuses to grant a role carrying permissions the actor does not hold', async () => {
    await f.prisma.permission.upsert({
      where: { code: 'platform.manage' },
      update: {},
      create: { code: 'platform.manage', nameAr: 'إدارة إعدادات المنصة' },
    });
    const powerful = await f.prisma.role.upsert({
      where: { code: 'test_powerful' },
      update: {},
      create: { code: 'test_powerful', nameAr: 'دور اختبار', scope: 'branch', isSystem: false },
    });
    const permission = await f.prisma.permission.findUniqueOrThrow({ where: { code: 'platform.manage' } });
    await f.prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: powerful.id, permissionId: permission.id } },
      update: {},
      create: { roleId: powerful.id, permissionId: permission.id },
    });

    const res = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/staff`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: newcomerId, roleCode: 'test_powerful', branchId: f.ids.branchA1 })
      .expect(403);
    expect(res.body.error.code).toBe('ROLE_ESCALATION');
  });

  it('revokes the assignment and the person loses access immediately', async () => {
    await request(f.app.getHttpServer())
      .delete(`/api/businesses/${f.ids.businessA}/staff/${grantId}`)
      .set('Authorization', `Bearer ${delegateToken}`)
      .expect(200);

    await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA1}`)
      .set('Authorization', `Bearer ${newcomerToken}`)
      .expect(403);

    const user = await f.prisma.user.findUniqueOrThrow({ where: { id: newcomerId } });
    expect(user.status).toBe('active');
  });

  it('manages branch holidays inside the branch scope', async () => {
    const added = await request(f.app.getHttpServer())
      .post(`/api/branches/${f.ids.branchA1}/holidays`)
      .set('Authorization', `Bearer ${branchManagerToken}`)
      .send({ date: '2027-01-07', reason: 'عيد' })
      .expect(201);

    const duplicate = await request(f.app.getHttpServer())
      .post(`/api/branches/${f.ids.branchA1}/holidays`)
      .set('Authorization', `Bearer ${branchManagerToken}`)
      .send({ date: '2027-01-07' })
      .expect(409);
    expect(duplicate.body.error.code).toBe('HOLIDAY_EXISTS');

    const otherManager = await f.tokenFor('manager.b1@fixture.invalid');
    await request(f.app.getHttpServer())
      .post(`/api/branches/${f.ids.branchA1}/holidays`)
      .set('Authorization', `Bearer ${otherManager}`)
      .send({ date: '2027-02-01' })
      .expect(403);

    const list = await request(f.app.getHttpServer())
      .get(`/api/branches/${f.ids.branchA1}/holidays`)
      .set('Authorization', `Bearer ${branchManagerToken}`)
      .expect(200);
    expect(list.body.map((h: { id: string }) => h.id)).toContain(added.body.id);

    await request(f.app.getHttpServer())
      .delete(`/api/branches/${f.ids.branchA1}/holidays/${added.body.id}`)
      .set('Authorization', `Bearer ${branchManagerToken}`)
      .expect(200);
  });
});
