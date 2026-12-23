import { AsyncLocalStorage } from 'node:async_hooks';
import type { PrismaClient } from '@prisma/client';

/**
 * The only errors worth a retry.
 *
 * P1001 is "Can't reach database server" and P1002 is a connection that timed
 * out on the way in. Both mean the query never reached the database, so running
 * it again cannot duplicate a write. Everything else - a unique violation, a
 * failed transaction, a constraint - may already have run, and retrying it would
 * be a second attempt at something that happened. Those are never retried here.
 */
const CONNECTION_ERROR_CODES = ['P1001', 'P1002'];

/** How long to wait before the single retry. */
export const RETRY_DELAY_MS = 2000;

/**
 * The Prisma code for a connection failure, or null for every other error.
 *
 * The engine attaches P1001 to "Can't reach database server". A driver-level
 * failure can arrive with the same message and no code at all, which is the same
 * event, so it is read as P1001; an error that carries any other code is left
 * alone however its message reads.
 */
export const connectionErrorCode = (error: unknown): string | null => {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string' && CONNECTION_ERROR_CODES.includes(code)) return code;
  if (code) return null;
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("Can't reach database server") ? 'P1001' : null;
};

/**
 * Which route is being served, so a retry can be logged with the request that
 * needed it instead of anonymously. Set per request by RouteContextMiddleware;
 * internal jobs set it themselves.
 */
const routeStorage = new AsyncLocalStorage<{ route: string }>();

export const runWithRoute = <T>(route: string, fn: () => T): T => routeStorage.run({ route }, fn);

export const currentRoute = (): string => routeStorage.getStore()?.route ?? 'no-route';

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Wake the database before a job does its own work.
 *
 * The scheduled jobs are POSTs, so they never went through the read-only
 * cold-start retry, and the first query of a job after an idle spell was the one
 * that returned 500. This runs a query that reads nothing and writes nothing,
 * retried once on a connection error, so the job's real work starts against a
 * database that is already answering. It takes the client as an argument rather
 * than being a method on it, so it works on the extended client too.
 */
export const warmUpDatabase = async (prisma: PrismaClient, job: string): Promise<void> => {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await runWithRoute(`job ${job}`, () => prisma.$queryRaw`SELECT 1`);
      return;
    } catch (error) {
      const code = connectionErrorCode(error);
      if (attempt === 2 || !code) throw error;
      console.warn(`[PrismaService] Connection error ${code} warming up for job ${job}: retrying once`);
      await sleep(RETRY_DELAY_MS);
    }
  }
};
