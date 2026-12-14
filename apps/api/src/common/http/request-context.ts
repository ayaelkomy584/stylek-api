import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Who is calling, as far as the edge in front of us will say. Kept per request so
 * anything that writes a record later in the same request (an audit row, a
 * session) can stamp it without every call site passing it along.
 */
export type RequestContext = {
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
};

const storage = new AsyncLocalStorage<RequestContext>();

export const currentRequest = (): RequestContext | undefined => storage.getStore();

export const runWithRequestContext = <T>(context: RequestContext, fn: () => T): T =>
  storage.run(context, fn);

/** The client address, not the proxy's. Render terminates TLS and forwards. */
export const clientIp = (req: { headers?: Record<string, unknown>; ip?: string }): string | null => {
  const header = req.headers?.['x-forwarded-for'];
  const forwarded = Array.isArray(header) ? String(header[0]) : typeof header === 'string' ? header.split(',')[0] : '';
  const candidate = (forwarded || req.ip || '').trim();
  if (!candidate) return null;
  // Express reports IPv4 over IPv6 as ::ffff:1.2.3.4; store the address a human reads.
  return candidate.replace(/^::ffff:/, '');
};

export const contextFromRequest = (req: {
  headers?: Record<string, unknown>;
  ip?: string;
  requestId?: string;
}): RequestContext => {
  const ua = req.headers?.['user-agent'];
  return {
    ip: clientIp(req),
    userAgent: typeof ua === 'string' ? ua.slice(0, 255) : null,
    requestId: req.requestId ?? null,
  };
};
