import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FcmService } from './fcm.service';

/**
 * Where the key comes from decides whether push works in production, and the
 * production source is a mounted file rather than a pasted environment value.
 */
describe('FcmService credentials', () => {
  const savedFile = process.env.FCM_SERVICE_ACCOUNT_FILE;
  const savedJson = process.env.FCM_SERVICE_ACCOUNT_JSON;

  afterEach(() => {
    if (savedFile === undefined) delete process.env.FCM_SERVICE_ACCOUNT_FILE;
    else process.env.FCM_SERVICE_ACCOUNT_FILE = savedFile;
    if (savedJson === undefined) delete process.env.FCM_SERVICE_ACCOUNT_JSON;
    else process.env.FCM_SERVICE_ACCOUNT_JSON = savedJson;
  });

  it('is off when there is no credential at all', () => {
    delete process.env.FCM_SERVICE_ACCOUNT_FILE;
    delete process.env.FCM_SERVICE_ACCOUNT_JSON;
    expect(new FcmService().isConfigured()).toBe(false);
  });

  it('reads the key from the mounted file, which is how a Render Secret File arrives', () => {
    delete process.env.FCM_SERVICE_ACCOUNT_JSON;
    const dir = mkdtempSync(join(tmpdir(), 'fcm-'));
    const path = join(dir, 'firebase-service-account.json');
    writeFileSync(
      path,
      JSON.stringify({
        project_id: 'stylek-push',
        client_email: 'firebase-adminsdk@stylek-push.iam.gserviceaccount.com',
        private_key: '-----BEGIN PRIVATE KEY-----\nMIIB\n-----END PRIVATE KEY-----\n',
      }),
    );
    process.env.FCM_SERVICE_ACCOUNT_FILE = path;
    expect(new FcmService().isConfigured()).toBe(true);
  });

  it('stays off when the file is missing rather than throwing', () => {
    delete process.env.FCM_SERVICE_ACCOUNT_JSON;
    process.env.FCM_SERVICE_ACCOUNT_FILE = join(tmpdir(), 'definitely-not-here', 'key.json');
    expect(new FcmService().isConfigured()).toBe(false);
  });
});
