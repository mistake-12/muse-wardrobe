import { configFromEnv } from '../packages/domain/config.mjs';
import { guardFatalErrors } from '../packages/domain/redact.mjs';
import { verifyCompose } from '../packages/domain/compose.mjs';
guardFatalErrors();
import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import os from 'node:os';
import { resolve } from 'node:path';
try {
  process.loadEnvFile();
} catch (error) {
  if (error.code === 'ENOENT')
    throw new Error(
      'Copy .env.example to .env and configure SESSION_SECRET before starting.',
    );
  throw error;
}
const a = configFromEnv(process.env);
const children = [];
let stopping = false;
async function run(command, args) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`${command} exited with ${code}`)),
    );
  });
}
let docker = process.env.DOCKER_BIN || 'docker';
if (!process.env.DOCKER_BIN && process.platform === 'darwin') {
  for (const candidate of [
    `${os.homedir()}/.docker/bin/docker`,
    '/Applications/Docker.app/Contents/Resources/bin/docker',
  ]) {
    try {
      await access(candidate);
      docker = candidate;
      break;
    } catch {}
  }
}
verifyCompose(docker, process.env);
await run(docker, [
  'compose',
  '-f',
  'compose.yaml',
  '-p',
  a.project,
  'up',
  '-d',
  '--wait',
]);
await run(process.execPath, ['packages/db/migrate.mjs']);
function start(name, args) {
  const env = { ...process.env };
  if (name === 'Web')
    for (const key of Object.keys(env))
      if (/TOKEN|KEY|SECRET|PASSWORD|DATABASE_URL|QODER_PAT/.test(key))
        delete env[key];
  const child = spawn(process.execPath, args, { stdio: 'inherit', env });
  children.push(child);
  child.on('error', (error) => {
    console.error(`${name}: ${error.message}`);
    stop(1);
  });
  child.on('exit', (code) => {
    if (!stopping) {
      console.error(`${name} stopped (${code}).`);
      stop(code || 1);
    }
  });
}
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill('SIGTERM');
  const timeout = setTimeout(() => {
    for (const child of children) child.kill('SIGKILL');
  }, 5000);
  timeout.unref();
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
start('API', ['apps/api/main.mjs']);
start('Worker', ['apps/worker/main.mjs']);
start('Web', [resolve('node_modules/vite/bin/vite.js')]);
console.log(
  'MUSE arch-a: http://' +
    a.viteHost +
    ':' +
    a.vitePort +
    ' API ' +
    a.apiPort +
    ' PID ' +
    process.pid,
);
