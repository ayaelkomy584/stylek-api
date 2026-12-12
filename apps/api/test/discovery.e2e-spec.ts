import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';

describe('Phase 3 discovery and favourites', () => {
  let f: Fixtures;
  let hiddenBranchId: string;
  let customerToken: string;

  beforeAll(async () => {
    f = await bootApp();
    customerToken = await f.tokenFor('customer@fixture.invalid');

    // A business still under review must never show up to customers.
    const pending = await f.prisma.business.create({
      data: {
        ownerUserId: (await f.prisma.user.findFirstOrThrow({ where: { email: 'owner.b@fixture.invalid' } })).id,
        nameAr: '[بيانات تجريبية] نشاط قيد المراجعة',
        phone: '+205000000031',
        status: 'pending_review',
        branches: {
          create: {
            nameAr: '[بيانات تجريبية] فرع مخفي',
            phone: '+205000000032',
            governorate: 'الدقهلية',
            city: 'بلقاس',
            addressLine: 'شارع مخفي',
            status: 'active',
            acceptingBookings: true,
            lat: 31.35,
            lng: 31.37,
          },
        },
      },
      include: { branches: true },
    });
    hiddenBranchId = pending.branches[0].id;
  });

  afterAll(async () => {
    await f.prisma.business.deleteMany({ where: { nameAr: { contains: 'قيد المراجعة' } } });
    await f.app.close();
  });

  it('hides branches of a business that is not approved', async () => {
    const list = await request(f.app.getHttpServer()).get('/api/public/branches?limit=50').expect(200);
    expect(list.body.data.map((b: { id: string }) => b.id)).not.toContain(hiddenBranchId);
    await request(f.app.getHttpServer()).get(`/api/public/branches/${hiddenBranchId}`).expect(404);
  });

  it('returns approved branches with price, rating and category', async () => {
    const res = await request(f.app.getHttpServer()).get('/api/public/branches?limit=50').expect(200);
    expect(res.body.total).toBeGreaterThanOrEqual(3);
    const branch = res.body.data.find((b: { id: string }) => b.id === f.ids.branchA1);
    expect(branch.businessName).toContain('النخيل');
    expect(branch.minPriceEgp).toBeGreaterThan(0);
    expect(branch.categories.map((c: { code: string }) => c.code)).toContain('barber');
  });

  it('filters by search text, category and availability', async () => {
    const byText = await request(f.app.getHttpServer()).get('/api/public/branches?q=حلاقة').expect(200);
    expect(byText.body.data.some((b: { id: string }) => b.id === f.ids.branchA1)).toBe(true);

    const byCategory = await request(f.app.getHttpServer()).get('/api/public/branches?category=care').expect(200);
    expect(byCategory.body.data.every((b: { categories: { code: string }[] }) => b.categories.some((c) => c.code === 'care'))).toBe(true);

    const available = await request(f.app.getHttpServer()).get('/api/public/branches?acceptingNow=true').expect(200);
    expect(available.body.data.every((b: { acceptingBookings: boolean }) => b.acceptingBookings)).toBe(true);
  });

  it('sorts by distance and applies a radius', async () => {
    const near = await request(f.app.getHttpServer())
      .get('/api/public/branches?lat=31.3562&lng=31.3794&sort=nearest')
      .expect(200);
    expect(near.body.data[0].id).toBe(f.ids.branchA1);
    expect(near.body.data[0].distanceKm).toBeLessThan(1);
    const distances = near.body.data.map((b: { distanceKm: number }) => b.distanceKm);
    expect([...distances].sort((a, b) => a - b)).toEqual(distances);

    const radius = await request(f.app.getHttpServer())
      .get('/api/public/branches?lat=31.3562&lng=31.3794&radiusKm=1')
      .expect(200);
    expect(radius.body.data.every((b: { distanceKm: number }) => b.distanceKm <= 1)).toBe(true);
    expect(radius.body.total).toBeLessThan(near.body.total);
  });

  it('serves a public branch page with services and hours', async () => {
    const res = await request(f.app.getHttpServer()).get(`/api/public/branches/${f.ids.branchA1}`).expect(200);
    expect(res.body.services.length).toBeGreaterThan(0);
    expect(res.body.services[0].priceEgp).toBeTruthy();
    expect(res.body.workingHours.length).toBe(7);
    expect(res.body.avatarUrl).toBeNull();
  });

  it('serves home sections and categories without a token', async () => {
    const home = await request(f.app.getHttpServer()).get('/api/public/home?lat=31.3562&lng=31.3794').expect(200);
    expect(home.body.nearby.length).toBeGreaterThan(0);
    expect(home.body.availableNow.length).toBeGreaterThan(0);
    expect(Array.isArray(home.body.offers)).toBe(true);

    const categories = await request(f.app.getHttpServer()).get('/api/public/categories').expect(200);
    expect(categories.body.map((c: { code: string }) => c.code)).toEqual(
      expect.arrayContaining(['barber', 'women_salon', 'makeup', 'care']),
    );
  });

  it('keeps favourites per account', async () => {
    await request(f.app.getHttpServer()).post(`/api/favorites/${f.ids.branchA1}`).expect(401);

    await request(f.app.getHttpServer())
      .post(`/api/favorites/${f.ids.branchA1}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(201);

    const list = await request(f.app.getHttpServer())
      .get('/api/favorites')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(list.body.map((b: { id: string }) => b.id)).toContain(f.ids.branchA1);

    await request(f.app.getHttpServer())
      .delete(`/api/favorites/${f.ids.branchA1}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    const after = await request(f.app.getHttpServer())
      .get('/api/favorites')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(after.body.map((b: { id: string }) => b.id)).not.toContain(f.ids.branchA1);
  });
});
