import type { PrismaService } from './prisma/prisma.service';

/**
 * Record that a scheduled job ran. Written after the work, never instead of it:
 * a bookkeeping failure must not turn a successful scan into an error, so it is
 * swallowed and logged rather than thrown.
 */
export async function recordJobRun(
  prisma: PrismaService,
  job: string,
  counts: unknown,
  ok = true,
): Promise<void> {
  try {
    await prisma.jobRun.create({ data: { job, ok, counts: (counts ?? {}) as object } });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error(`job_runs write failed for ${job}`, error instanceof Error ? error.message : error);
  }
}
