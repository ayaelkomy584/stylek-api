import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Serverless Postgres (Neon) scales compute to zero when idle, so the first
 * connection after a quiet period can be refused while the database wakes up.
 * Both the initial connect and the first queries retry instead of surfacing a
 * 500 to a customer who happened to be the one to wake the app.
 */
const isColdStartError = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("Can't reach database server") ||
    message.includes('Connection refused') ||
    message.includes('ECONNREFUSED') ||
    message.includes('Timed out fetching a new connection') ||
    message.includes('Server has closed the connection')
  );
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super();
  }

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
}
