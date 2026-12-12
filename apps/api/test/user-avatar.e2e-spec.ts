import request from 'supertest';
import sharp from 'sharp';
import { bootApp, type Fixtures } from './helpers';

describe('User profile photo', () => {
  let f: Fixtures;
  let customerToken: string;
  let customerId: string;
  let adminToken: string;
  let png: Buffer;

  beforeAll(async () => {
    f = await bootApp();
    customerToken = await f.tokenFor('customer@fixture.invalid');
    adminToken = await f.tokenFor('admin@fixture.invalid');
    const customer = await f.prisma.user.findFirstOrThrow({ where: { email: 'customer@fixture.invalid' } });
    customerId = customer.id;
    png = await sharp({ create: { width: 60, height: 80, channels: 3, background: '#C6A15B' } }).png().toBuffer();
  });

  afterAll(async () => {
    await f.app.close();
  });

  it('rejects a non-image body', async () => {
    const res = await request(f.app.getHttpServer())
      .post('/api/users/me/avatar')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Content-Type', 'image/png')
      .send(Buffer.from('nope'))
      .expect(400);
    expect(res.body.error.code).toBe('AVATAR_INVALID_IMAGE');
  });

  it('requires a token to upload', async () => {
    await request(f.app.getHttpServer())
      .post('/api/users/me/avatar')
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(401);
  });

  it('stores a 512x512 webp and serves it publicly with an ETag', async () => {
    await request(f.app.getHttpServer())
      .post('/api/users/me/avatar')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(201);

    const fetched = await request(f.app.getHttpServer())
      .get(`/api/users/${customerId}/avatar`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(fetched.headers['content-type']).toBe('image/webp');
    const meta = await sharp(fetched.body as Buffer).metadata();
    expect(meta.width).toBe(512);
    expect(meta.height).toBe(512);
    expect(fetched.headers.etag).toBeTruthy();
  });

  it('exposes avatarUrl in me and in the admin users list', async () => {
    const me = await request(f.app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(me.body.user.avatarUrl).toBe(`/api/users/${customerId}/avatar`);

    const list = await request(f.app.getHttpServer())
      .get('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const row = list.body.data.find((u: { id: string }) => u.id === customerId);
    expect(row.avatarUrl).toBe(`/api/users/${customerId}/avatar`);
  });

  it('clears the photo and falls back to no URL', async () => {
    await request(f.app.getHttpServer())
      .delete('/api/users/me/avatar')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    await request(f.app.getHttpServer()).get(`/api/users/${customerId}/avatar`).expect(404);

    const me = await request(f.app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(me.body.user.avatarUrl).toBeNull();
  });
});
