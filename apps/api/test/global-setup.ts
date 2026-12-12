import { execSync } from 'node:child_process';
import { Client } from 'pg';

const TEST_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://stylek:stylek@127.0.0.1:5433/stylek_test?schema=public';

export default async function globalSetup(): Promise<void> {
  const url = new URL(TEST_URL);
  const admin = new Client({
    host: url.hostname,
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: 'postgres',
  });
  await admin.connect();
  const name = url.pathname.replace(/^\//, '');
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (exists.rowCount === 0) {
    await admin.query(`CREATE DATABASE "${name}"`);
  }
  await admin.end();

  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: TEST_URL },
  });
  execSync('npx ts-node --transpile-only prisma/seed.ts', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: TEST_URL, NODE_ENV: 'test' },
  });
}
