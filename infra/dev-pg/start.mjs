// Starts a local PostgreSQL for development when Docker is not available.
// Data lives in ./data and survives restarts.
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const dataDir = new URL('./data', import.meta.url).pathname;
const pidFile = join(dataDir, 'postmaster.pid');
if (existsSync(pidFile)) rmSync(pidFile, { force: true });

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'stylek',
  password: 'stylek',
  port: Number(process.env.PGPORT ?? 5433),
  persistent: true,
});

if (!existsSync(join(dataDir, 'PG_VERSION'))) {
  await pg.initialise();
}
await pg.start();
await pg.createDatabase('stylek').catch(() => {});
await pg.createDatabase('stylek_test').catch(() => {});
console.log('postgres ready on port', process.env.PGPORT ?? 5433);
process.stdin.resume();
