import { generateKeyPairSync } from 'node:crypto';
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

/**
 * What actually goes on the wire. A data-only message is silent once the app is
 * not in the foreground, so the words have to travel with it; and a channel_id
 * that the app never created makes Android drop the notification without a
 * trace, which is why none is named here.
 */
describe('FcmService message shape', () => {
  const savedFile = process.env.FCM_SERVICE_ACCOUNT_FILE;
  const savedJson = process.env.FCM_SERVICE_ACCOUNT_JSON;

  afterEach(() => {
    if (savedFile === undefined) delete process.env.FCM_SERVICE_ACCOUNT_FILE;
    else process.env.FCM_SERVICE_ACCOUNT_FILE = savedFile;
    if (savedJson === undefined) delete process.env.FCM_SERVICE_ACCOUNT_JSON;
    else process.env.FCM_SERVICE_ACCOUNT_JSON = savedJson;
  });

  it('sends the banner words beside the data, and names no channel', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const dir = mkdtempSync(join(tmpdir(), 'fcm-'));
    const path = join(dir, 'firebase-service-account.json');
    writeFileSync(
      path,
      JSON.stringify({
        project_id: 'stylek-push',
        client_email: 'firebase-adminsdk@stylek-push.iam.gserviceaccount.com',
        private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      }),
    );
    process.env.FCM_SERVICE_ACCOUNT_FILE = path;
    delete process.env.FCM_SERVICE_ACCOUNT_JSON;

    const bodies: string[] = [];
    const savedFetch = global.fetch;
    global.fetch = (async (url: unknown, init?: { body?: unknown }) => {
      bodies.push(typeof init?.body === 'string' ? init.body : String(init?.body));
      if (String(url).includes('oauth2')) {
        return new Response(JSON.stringify({ access_token: 'ya29.test', expires_in: 3600 }), { status: 200 });
      }
      return new Response(JSON.stringify({ name: 'projects/stylek-push/messages/1' }), { status: 200 });
    }) as typeof global.fetch;

    try {
      const result = await new FcmService().send(
        'token-abc',
        { type: 'booking_confirmed', businessName: 'صالون' },
        { title: 'حجزك اتأكد', body: 'صالون أكد حجزك' },
      );
      expect(result).toBe('sent');
    } finally {
      global.fetch = savedFetch;
    }

    const sent = JSON.parse(bodies[bodies.length - 1]) as {
      message: {
        notification?: { title: string; body: string };
        data: Record<string, string>;
        android: { priority: string; notification?: { channel_id?: string; sound?: string } };
      };
    };
    expect(sent.message.notification).toEqual({ title: 'حجزك اتأكد', body: 'صالون أكد حجزك' });
    expect(sent.message.data.type).toBe('booking_confirmed');
    expect(sent.message.android.priority).toBe('high');
    // No channel is named until the app build that creates it is installed:
    // naming one Android does not have drops the notification with no error.
    expect(sent.message.android.notification?.channel_id).toBeUndefined();
    expect(sent.message.android.notification?.sound).toBe('default');
  });
});
