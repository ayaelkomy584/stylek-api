import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { connectionErrorCode, currentRoute, RETRY_DELAY_MS, sleep } from './connection-error';

/**
 * Serverless Postgres (Neon) scales compute to zero when idle, so the first
 * connection after a quiet period can be refused while the database wakes up.
 * Both the initial connect and the first queries retry instead of surfacing a
 * 500 to whoever happened to be first - a customer, or the scheduled job.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      try {
        await this.$connect();
        return;
      } catch (error) {
        if (attempt === 5) throw error;
        this.logger.warn(`Database connect failed (attempt ${attempt}), retrying`);
        await sleep(2000 * attempt);
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /**
   * The same client with one safety net: a query whose connection was refused is
   * run once more.
   *
   * A refused connection means the query never reached the database, so a second
   * attempt at that same query cannot duplicate anything. That is the whole of
   * what is retried: P1001 and P1002 only, once, and never a query that may have
   * run. Each retry is logged at warn with the code and the route, so a pattern
   * stays visible instead of disappearing into a clean answer.
   */
  withConnectionRetry(): PrismaService {
    const extended = this.$extends({
      query: {
        $allOperations: async ({ model, operation, args, query }) => {
          try {
            return await query(args);
          } catch (error) {
            const code = connectionErrorCode(error);
            if (!code) throw error;
            this.logger.warn(
              `Connection error ${code} on ${model ?? 'query'}.${operation} at ${currentRoute()}: retrying once`,
            );
            await sleep(RETRY_DELAY_MS);
            return query(args);
          }
        },
      },
    });
    // The extended client is the same connection with a wrapped query layer; the
    // cast keeps the type the rest of the app already injects.
    return extended as unknown as PrismaService;
  }
}
