// Local product walk-through with the real API. Run after npm run build.
// Uses a dedicated schema in the local test database. No model calls.
import pg from 'pg';
import { preview } from 'vite';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { parseEnv } from 'node:util';
import { createApp } from '../apps/api/app.mjs';
import { ensureUser, migrate, one, transaction } from '../packages/db/index.mjs';
import { prepareGuestWardrobe } from '../server/guest-wardrobe.mjs';

const envFile = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
const db =
  process.env.TEST_DATABASE_URL ||
  parseEnv(await readFile(envFile || '.env', 'utf8')).TEST_DATABASE_URL;
if (
  !db ||
  !['localhost', '127.0.0.1'].includes(new URL(db).hostname) ||
  !/^\/muse_test[a-z0-9_]*$/.test(new URL(db).pathname)
)
  throw new Error('Set TEST_DATABASE_URL to a local muse_test database');
const check = process.argv.includes('--check');
const host = '127.0.0.1',
  port = Number(process.env.STUDIO_PORT || (check ? 5194 : 5195));
const outDir = process.env.STUDIO_DIST || 'dist';
const schema = 'wardrobe_preview_' + (check ? randomBytes(10).toString('hex') : port);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid port');
const pool = new pg.Pool({ connectionString: db, options: '-c search_path=' + schema });
await pool.query('CREATE SCHEMA IF NOT EXISTS ' + schema);
await migrate(pool);
const mediaRoot = '.local/' + schema;
await mkdir(mediaRoot, { recursive: true });
const seed = await prepareGuestWardrobe(mediaRoot, outDir + '/assets/garments');
const devUserId = await transaction(pool, async (conn) => {
  const prior = await one(conn, 'SELECT id FROM users LIMIT 1');
  if (prior) return prior.id;
  const owner = randomUUID();
  await ensureUser(conn, owner, 'preview:' + owner, '我的衣橱');
  await seed(conn, owner);
  return owner;
});
const appOrigin = 'http://' + host + ':' + port;
const app = await createApp({
  pool,
  devUserId,
  devAuth: true,
  appOrigin,
  mediaRoot,
  sessionSecret: randomBytes(32).toString('hex'),
});
const target = await app.listen({ host, port: 0 });
const server = await preview({
  configFile: false,
  envFile: false,
  build: { outDir },
  preview: { host, port, strictPort: true, proxy: { '/api': { target } } },
});
console.log(
  'MUSE wardrobe preview ready',
  appOrigin + '/?screen=profile&scene=meeting',
  appOrigin + '/?screen=wardrobe&tab=care',
  appOrigin + '/?screen=profile&tab=body',
);
async function close() {
  await server.close();
  await app.close();
  if (check) {
    await pool.query('DROP SCHEMA ' + schema + ' CASCADE');
    await rm(mediaRoot, { recursive: true, force: true });
  }
  await pool.end();
}
process.once('SIGTERM', close);
process.once('SIGINT', close);
if (check) {
  try {
    const { checkStudio } = await import('./check-wardrobe.mjs');
    await checkStudio(appOrigin);
  } finally {
    await close();
  }
}
