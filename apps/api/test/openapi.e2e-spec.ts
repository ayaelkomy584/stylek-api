import request from 'supertest';
import { bootApp, type Fixtures } from './helpers';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

describe('OpenAPI document', () => {
  let f: Fixtures;

  beforeAll(async () => {
    f = await bootApp();
  });

  afterAll(async () => {
    await f.app.close();
  });

  it('is generated from the running app and covers the phase 1 surface', () => {
    const config = new DocumentBuilder().setTitle('STYLEK API').setVersion('0.1.0').addBearerAuth().build();
    const document = SwaggerModule.createDocument(f.app, config);
    const paths = Object.keys(document.paths);
    for (const expected of [
      '/api/health',
      '/api/auth/otp/request',
      '/api/auth/otp/verify',
      '/api/auth/me',
      '/api/businesses',
      '/api/businesses/{businessId}/branches',
      '/api/branches/{branchId}',
      '/api/branches/{branchId}/services',
      '/api/platform/audit-logs',
    ]) {
      expect(paths).toContain(expected);
    }
    expect(paths.length).toBeGreaterThanOrEqual(15);
  });

  it('serves the health endpoint without a token', async () => {
    const res = await request(f.app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('up');
  });
});
