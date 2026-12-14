import {
  assertIsolation,
  databaseTarget,
} from '../packages/domain/isolation.mjs';
import { verifyDatabase } from '../packages/db/index.mjs';
import { guardFatalErrors } from '../packages/domain/redact.mjs';
guardFatalErrors();
import pg from 'pg';
import { spawn } from 'node:child_process';
try {
  process.loadEnvFile();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
assertIsolation(process.env);
const url = databaseTarget(process.env, true);
const name = url.pathname.slice(1);
const adminUrl = new URL(url);
adminUrl.pathname = '/postgres';
const admin = new pg.Client({ connectionString: adminUrl.toString() });
await admin.connect();
try {
  await verifyDatabase(admin, 'postgres');
  const existing = await admin.query(
    'SELECT 1 FROM pg_database WHERE datname=$1',
    [name],
  );
  if (!existing.rows.length) await admin.query(`CREATE DATABASE "${name}"`);
} finally {
  await admin.end();
}
const testClient = new pg.Client({ connectionString: url.toString() });
await testClient.connect();
try {
  await verifyDatabase(testClient, name);
} finally {
  await testClient.end();
}
const testEnv = { ...process.env, TEST_DATABASE_URL: url.toString() };
for (const key of Object.keys(testEnv))
  if (/TOKEN|KEY|SECRET|PASSWORD|QODER_PAT/.test(key)) delete testEnv[key];
const child = spawn(process.execPath, ['scripts/run-tests.mjs'], {
  stdio: 'inherit',
  env: testEnv,
});
child.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
