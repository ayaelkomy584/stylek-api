import { Injectable, Logger } from '@nestjs/common';
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

/**
 * FCM HTTP v1, the current API: the legacy server key endpoint was retired in
 * 2024, so nothing here talks to it.
 *
 * Credentials come from one of two places, checked in this order:
 *
 *   FCM_SERVICE_ACCOUNT_FILE  the path of the key file on disk, which is what a
 *                             Render Secret File is: mounted at boot, kept across
 *                             deploys, never typed into a masked field.
 *   FCM_SERVICE_ACCOUNT_JSON  the key itself, raw JSON or base64 of it. Kept for
 *                             a local run, not for the dashboard.
 *
 * With neither present every call is a no-op that reports "not configured", so
 * the API behaves exactly as it does today and simply never sends.
 */
/** Data-only, all values strings: FCM rejects anything else. */
export type PushPayload = Record<string, string>;

/**
 * The Android channel the app creates at startup, named in the owner's words:
 * «الحجوزات». A message that names a channel the app has not created is dropped
 * by Android with no error at all, so this constant and the app build that
 * creates the channel travel together. It is deliberately not used on the wire
 * yet: the build in his hand has no such channel, and a push that silently stops
 * arriving is worse than one that keeps arriving on the default channel.
 */
export const ANDROID_CHANNEL_ID = 'stylek_notifications';

type ServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

@Injectable()
export class FcmService {
  private readonly logger = new Logger(FcmService.name);
  private cachedToken: { value: string; expiresAt: number } | null = null;
  private account: ServiceAccount | null | undefined;

  /** Reads the key once; null means pushes are off in this environment. */
  private credentials(): ServiceAccount | null {
    if (this.account !== undefined) return this.account;
    const raw = this.rawCredentials();
    if (!raw) {
      this.account = null;
      return null;
    }
    try {
      const json = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
      const parsed = JSON.parse(json) as ServiceAccount;
      if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
        this.logger.warn('FCM_SERVICE_ACCOUNT_JSON is missing project_id, client_email or private_key');
        this.account = null;
        return null;
      }
      // A key pasted through an env field often keeps its literal \n sequences.
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      this.account = parsed;
      return parsed;
    } catch (error) {
      this.logger.warn(`FCM_SERVICE_ACCOUNT_JSON could not be parsed: ${(error as Error).message}`);
      this.account = null;
      return null;
    }
  }

  /** The key as text: from the mounted file when there is one, else the env. */
  private rawCredentials(): string | null {
    const path = process.env.FCM_SERVICE_ACCOUNT_FILE?.trim();
    if (path) {
      try {
        return readFileSync(path, 'utf8');
      } catch (error) {
        this.logger.warn(`FCM_SERVICE_ACCOUNT_FILE ${path} could not be read: ${(error as Error).message}`);
      }
    }
    const inline = process.env.FCM_SERVICE_ACCOUNT_JSON?.trim();
    return inline || null;
  }

  isConfigured(): boolean {
    return this.credentials() != null;
  }

  /** The OAuth2 access token, signed locally and reused until it nearly expires. */
  private async accessToken(): Promise<string | null> {
    const account = this.credentials();
    if (!account) return null;
    const now = Math.floor(Date.now() / 1000);
    if (this.cachedToken && this.cachedToken.expiresAt - 60 > now) return this.cachedToken.value;

    const header = { alg: 'RS256', typ: 'JWT' };
    const claims = {
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    };
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${encode(header)}.${encode(claims)}`;
    const signer = createSign('RSA-SHA256');
    signer.update(unsigned);
    const signature = signer.sign(account.private_key, 'base64url');
    const assertion = `${unsigned}.${signature}`;

    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    });
    if (!response.ok) {
      this.logger.warn(`FCM token exchange failed: ${response.status} ${await response.text().catch(() => '')}`);
      return null;
    }
    const body = (await response.json()) as { access_token: string; expires_in: number };
    this.cachedToken = { value: body.access_token, expiresAt: now + (body.expires_in ?? 3600) };
    return body.access_token;
  }

  /**
   * Sends one message. The data payload is what the app routes on; the optional
   * notification block is what the phone draws itself when the app is not in the
   * foreground, which a data-only message never does.
   *
   * Returns 'sent', 'unregistered' when the token is dead and should be pruned,
   * or 'failed'.
   */
  async send(
    token: string,
    payload: PushPayload,
    words?: { title: string; body: string } | null,
  ): Promise<'sent' | 'unregistered' | 'failed' | 'not_configured'> {
    const account = this.credentials();
    if (!account) return 'not_configured';
    const accessToken = await this.accessToken();
    if (!accessToken) return 'failed';

    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        message: {
          token,
          // The app routes on the data and draws its own list rows from it.
          data: payload,
          // The banner is drawn by the system, and the system only draws it when
          // the message carries the words: a data-only message is silent once the
          // app is not in the foreground, which is most of the time.
          ...(words ? { notification: { title: words.title, body: words.body } } : {}),
          android: {
            priority: 'high',
            // The channel the app creates at startup, in the owner's words:
            // «الحجوزات». Naming a channel the app has not created makes Android
            // drop the notification with no error at all, so this line and the
            // app build travel together: 0.2.29 and later create it. Before that
            // build the channel is deliberately absent and Android's default is
            // used, because a silent push is worse than one on the wrong channel.
            notification: { sound: 'default', channelId: ANDROID_CHANNEL_ID },
          },
          apns: {
            headers: { 'apns-priority': '10' },
            payload: { aps: words ? { alert: { title: words.title, body: words.body }, sound: 'default' } : { contentAvailable: true } },
          },
        },
      }),
    });

    if (response.ok) return 'sent';
    const text = await response.text().catch(() => '');
    // A token FCM no longer knows is dead weight: the app re-registers on launch.
    if (response.status === 404 || text.includes('UNREGISTERED') || text.includes('INVALID_ARGUMENT')) {
      return 'unregistered';
    }
    this.logger.warn(`FCM send failed: ${response.status} ${text.slice(0, 200)}`);
    return 'failed';
  }
}
