import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The scheduled jobs that run on their own clock. Each one gets its own token,
 * all of them derived from JWT_SECRET, which the service already holds. Nothing
 * plaintext lives in the environment, in a repository secret or in a dashboard
 * field, and a token for one job is not a token for another.
 */
export type JobScope = 'booking-expiry' | 'subscription-reminders' | 'appointment-reminders' | 'guest-purge' | 'invite-rewards';

/** The token a caller must present for one job. Null when the secret is missing. */
export function jobToken(scope: JobScope, secret: string | undefined = process.env.JWT_SECRET): string | null {
  if (!secret) return null;
  return createHmac('sha256', secret).update(`stylek-jobs:${scope}`).digest('hex');
}

/** Constant-time check of the presented token. Compared, never logged. */
export function jobTokenAccepted(given: string | undefined, scope: JobScope): boolean {
  if (!given) return false;
  const expected = jobToken(scope);
  if (!expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
