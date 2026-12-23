import { AsyncLocalStorage } from 'node:async_hooks';
import type { PrismaClient } from '@prisma/client';

/**
 * The only errors worth a retry, and what each one is allowed to retry.
 *
 * P1001 means the database was never reached, so the statement cannot have run
 * and a second attempt is safe whatever the operation is.
 *
 * P1002 means the server was reached and then timed out. The statement may
 * already have run, so a mutation retried on P1002 could write twice: a second
 * booking, a second push, a second reward. Only reads are retried on P1002, and
 * only model reads - not raw SQL, which can be a write or can be holding a lock
 * inside a transaction.
 *
 * Every other error - a unique violation, a constraint, a failed transaction -
 * is never retried, because it either already happened or tells us something.
 */
const CONNECTION_ERROR_CODES = ['P1001', 'P1002'];

/** Prisma operations that only read. */
const READ_OPERATIONS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
]);

/**
 * Whether this failure may be retried for this operation. P1001: anything.
 * P1002: reads only, because the statement may already have run.
 */
export const retryableConnectionError = (code: string, operation: string): boolean =>
  code === 'P1001' || (code === 'P1002' && READ_OPERATIONS.has(operation));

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
  // SELECT 1 reads nothing and writes nothing, so both codes are safe to retry
  // here even though P1002 means the statement may have run: a second SELECT 1
  // has no effect to duplicate.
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
