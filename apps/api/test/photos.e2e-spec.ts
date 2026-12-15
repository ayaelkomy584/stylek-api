import request from 'supertest';
import sharp from 'sharp';
import { bootApp, type Fixtures } from './helpers';

describe('Business shop photos', () => {
  let f: Fixtures;
  let ownerA: string;
  let ownerB: string;
  let employee: string;
  let png: Buffer;

  beforeAll(async () => {
    f = await bootApp();
    ownerA = await f.tokenFor('owner.a@fixture.invalid');
    ownerB = await f.tokenFor('owner.b@fixture.invalid');
    employee = await f.tokenFor('employee.a1@fixture.invalid');
    png = await sharp({ create: { width: 2400, height: 1600, channels: 3, background: '#8a5a2b' } })
      .png()
      .toBuffer();
  });

  afterAll(async () => {
    await f.app.close();
  });

  it('rejects a body that is not an image', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/photos`)
      .set('Authorization', `Bearer ${ownerA}`)
      .set('Content-Type', 'image/png')
      .send(Buffer.from('this is not an image'))
      .expect(400);
    expect(res.body.error.code).toBe('PHOTO_INVALID_IMAGE');
  });

  it('rejects an image larger than 4 MB', async () => {
    const big = Buffer.alloc(4 * 1024 * 1024 + 10, 7);
    const res = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/photos`)
      .set('Authorization', `Bearer ${ownerA}`)
      .set('Content-Type', 'image/png')
      .send(big)
      .expect(413);
    expect(res.body.error.code).toBe('PHOTO_TOO_LARGE');
  });

  it('refuses an employee who only works at a branch', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/photos`)
      .set('Authorization', `Bearer ${employee}`)
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(403);
    expect(res.body.error.code).toBe('PERMISSION_DENIED');
  });

  it('uploads, reads back on the business, and serves the stored WebP', async () => {
    const up = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/photos`)
      .set('Authorization', `Bearer ${ownerA}`)
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(201);
    expect(up.body.position).toBe(0);
    expect(up.body.url).toBe(`/api/businesses/${f.ids.businessA}/photos/${up.body.id}`);

    const business = await request(f.app.getHttpServer())
      .get(`/api/businesses/${f.ids.businessA}`)
      .set('Authorization', `Bearer ${ownerA}`)
      .expect(200);
    expect((business.body.photos as { id: string }[]).map((p) => p.id)).toEqual([up.body.id]);

    const img = await request(f.app.getHttpServer()).get(up.body.url).expect(200);
    expect(img.headers['content-type']).toContain('image/webp');
    const meta = await sharp(img.body as Buffer).metadata();
    expect(meta.format).toBe('webp');
    // 2400 wide comes back at 1600, the long edge.
    expect(meta.width).toBe(1600);

    // The public branch payload carries the photos too, so a card can draw them.
    const branch = await request(f.app.getHttpServer())
      .get(`/api/public/branches/${f.ids.branchA1}`)
      .expect(200);
    const photos = (branch.body.business?.photos ?? []) as { id: string }[];
    expect(photos.map((p) => p.id)).toContain(up.body.id);

    await request(f.app.getHttpServer())
      .delete(`/api/businesses/${f.ids.businessA}/photos/${up.body.id}`)
      .set('Authorization', `Bearer ${ownerA}`)
      .expect(200);
  });

  it('replaces a photo without moving it, and deletes it', async () => {
    const up = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/photos`)
      .set('Authorization', `Bearer ${ownerA}`)
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(201);

    const before = await request(f.app.getHttpServer()).get(up.body.url).expect(200);
    const etag = before.headers.etag as string;

    const replaced = await request(f.app.getHttpServer())
      .put(`/api/businesses/${f.ids.businessA}/photos/${up.body.id}`)
      .set('Authorization', `Bearer ${ownerA}`)
      .set('Content-Type', 'image/png')
      .send(await sharp({ create: { width: 300, height: 300, channels: 3, background: '#123456' } }).png().toBuffer())
      .expect(200);
    expect(replaced.body.position).toBe(up.body.position);
    expect(replaced.body.id).toBe(up.body.id);

    const after = await request(f.app.getHttpServer()).get(up.body.url).expect(200);
    expect(after.headers.etag).not.toBe(etag);
    expect((after.body as Buffer).length).toBeLessThan((before.body as Buffer).length);

    const del = await request(f.app.getHttpServer())
      .delete(`/api/businesses/${f.ids.businessA}/photos/${up.body.id}`)
      .set('Authorization', `Bearer ${ownerA}`)
      .expect(200);
    expect(del.body.deleted).toBe(true);
    await request(f.app.getHttpServer()).get(up.body.url).expect(404);
  });

  it('refuses a ninth photo', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 8; i += 1) {
      const res = await request(f.app.getHttpServer())
        .post(`/api/businesses/${f.ids.businessA}/photos`)
        .set('Authorization', `Bearer ${ownerA}`)
        .set('Content-Type', 'image/png')
        .send(png)
        .expect(201);
      ids.push(res.body.id);
    }
    const ninth = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/photos`)
      .set('Authorization', `Bearer ${ownerA}`)
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(409);
    expect(ninth.body.error.code).toBe('PHOTO_LIMIT_REACHED');

    for (const id of ids) {
      await request(f.app.getHttpServer())
        .delete(`/api/businesses/${f.ids.businessA}/photos/${id}`)
        .set('Authorization', `Bearer ${ownerA}`)
        .expect(200);
    }
  });

  it('keeps one business out of another business photos', async () => {
    const up = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/photos`)
      .set('Authorization', `Bearer ${ownerA}`)
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(201);

    const res = await request(f.app.getHttpServer())
      .delete(`/api/businesses/${f.ids.businessB}/photos/${up.body.id}`)
      .set('Authorization', `Bearer ${ownerB}`)
      .expect(404);
    expect(res.body.error.code).toBe('PHOTO_NOT_FOUND');

    await request(f.app.getHttpServer())
      .delete(`/api/businesses/${f.ids.businessA}/photos/${up.body.id}`)
      .set('Authorization', `Bearer ${ownerA}`)
      .expect(200);
  });
});
