import request from 'supertest';
import sharp from 'sharp';
import { bootApp, type Fixtures } from './helpers';

describe('Business avatar', () => {
  let f: Fixtures;
  let ownerA: string;
  let managerB1: string;
  let png: Buffer;

  beforeAll(async () => {
    f = await bootApp();
    ownerA = await f.tokenFor('owner.a@fixture.invalid');
    managerB1 = await f.tokenFor('manager.b1@fixture.invalid');
    png = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#092747' } })
      .png()
      .toBuffer();
  });

  afterAll(async () => {
    await f.app.close();
  });

  it('rejects a body that is not an image', async () => {
    const res = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/avatar`)
      .set('Authorization', `Bearer ${ownerA}`)
      .set('Content-Type', 'image/png')
      .send(Buffer.from('this is not an image'))
      .expect(400);
    expect(res.body.error.code).toBe('AVATAR_INVALID_IMAGE');
  });

  it('rejects an image larger than 2 MB', async () => {
    const big = Buffer.alloc(2 * 1024 * 1024 + 10, 7);
    const res = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/avatar`)
      .set('Authorization', `Bearer ${ownerA}`)
      .set('Content-Type', 'image/png')
      .send(big)
      .expect(413);
    expect(res.body.error.code).toBe('AVATAR_TOO_LARGE');
  });

  it('refuses an upload from a manager of another business', async () => {
    await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/avatar`)
      .set('Authorization', `Bearer ${managerB1}`)
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(403);
  });

  it('stores the image as 512x512 webp and serves it with an ETag', async () => {
    const upload = await request(f.app.getHttpServer())
      .post(`/api/businesses/${f.ids.businessA}/avatar`)
      .set('Authorization', `Bearer ${ownerA}`)
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(201);
    expect(upload.body.bytes).toBeGreaterThan(0);

    const fetched = await request(f.app.getHttpServer())
      .get(`/api/businesses/${f.ids.businessA}/avatar`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(fetched.headers['content-type']).toBe('image/webp');
    expect(fetched.headers['cache-control']).toContain('max-age=3600');
    const etag = fetched.headers.etag as string;
    expect(etag).toBeTruthy();

    const meta = await sharp(fetched.body as Buffer).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(512);
    expect(meta.height).toBe(512);

    await request(f.app.getHttpServer())
      .get(`/api/businesses/${f.ids.businessA}/avatar`)
      .set('If-None-Match', etag)
      .expect(304);
  });

  it('exposes a stable avatar URL on the business and clears it on delete', async () => {
    const listed = await request(f.app.getHttpServer())
      .get('/api/businesses')
      .set('Authorization', `Bearer ${ownerA}`)
      .expect(200);
    const row = listed.body.data.find((b: { id: string }) => b.id === f.ids.businessA);
    expect(row.avatarUrl).toBe(`/api/businesses/${f.ids.businessA}/avatar`);
    expect(row.avatarBytes).toBeUndefined();

    await request(f.app.getHttpServer())
      .delete(`/api/businesses/${f.ids.businessA}/avatar`)
      .set('Authorization', `Bearer ${ownerA}`)
      .expect(200);

    const gone = await request(f.app.getHttpServer())
      .get(`/api/businesses/${f.ids.businessA}/avatar`)
      .expect(404);
    expect(gone.body.error.code).toBe('AVATAR_NOT_SET');
  });
});
