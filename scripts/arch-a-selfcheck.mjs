import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { createConnection } from 'node:net';
import { resolveConfig } from 'vite';
import { configFromEnv } from '../packages/domain/config.mjs';
import { databaseTarget } from '../packages/domain/isolation.mjs';
import { verifyCompose } from '../packages/domain/compose.mjs';

const check = (condition, label) => {
  if (!condition) throw Error('arch-a check failed: ' + label);
};
const git = (...args) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
const root = realpathSync(process.cwd());
check(
  root === realpathSync(resolve(import.meta.dirname, '..')) &&
    root === realpathSync(git('rev-parse', '--show-toplevel')) &&
    root.endsWith('muse-a'),
  'repository root',
);
if (process.platform === 'win32')
  check(
    root === String.raw`C:\Users\Vance\Codex-Mac\Projects\整合创新\muse-a`,
    'A workspace',
  );
check(
  realpathSync(git('rev-parse', '--git-common-dir')) ===
    resolve(root, '.git') && !existsSync('.git/objects/info/alternates'),
  'independent git objects',
);
check(
  git('branch', '--show-current') === 'arch-a/integration' &&
    !/muse-wardrobe/i.test(git('remote', '-v')),
  'branch / remotes',
);
git(
  'merge-base',
  '--is-ancestor',
  '5a4209d2fcb9f621a1c787ca326dd5bfa8bc3332',
  'HEAD',
);
const env = { ...parseEnv(readFileSync('.env', 'utf8')), ...process.env };
const a = configFromEnv(env);
databaseTarget(env, true);
check(!a.ikawnLiveCallsEnabled && !a.justOneApiLiveEnabled, 'offline mode');
verifyCompose(env.DOCKER_BIN || 'docker', env);
const vite = await resolveConfig({ server: { host: '0.0.0.0' } }, 'serve');
check(
  vite.server.host === a.viteHost &&
    vite.server.port === a.vitePort &&
    vite.server.strictPort &&
    vite.server.proxy['/api'].target ===
      'http://' + a.apiHost + ':' + a.apiPort &&
    !Object.keys(vite.env).some((k) => k.startsWith('VITE_')),
  'Vite host, proxy or client env',
);
console.log(
  'PASS arch-a Git, configuration, Compose, Vite',
  a.vitePort,
  a.apiPort,
  a.postgresPort,
);
if (existsSync('dist/index.html')) {
  check(
    readFileSync('dist/index.html', 'utf8').includes(
      a.archId + ' ' + a.buildId,
    ),
    'build marker',
  );
  const secrets = [
    'JUSTONEAPI_TOKEN',
    'IKAWN_API_KEY',
    'QODER_ACCESS_TOKEN',
    'SESSION_SECRET',
  ]
    .map((k) => env[k])
    .filter(Boolean);
  for (const file of readdirSync('dist', { recursive: true }).filter((x) =>
    /\.(js|html|map|css)$/.test(x),
  )) {
    const bytes = readFileSync(resolve('dist', file));
    check(!secrets.some((v) => bytes.includes(v)), 'client secret scan');
  }
  console.log('PASS dist build marker and secret scan');
}
const clean = { ...process.env };
for (const key of Object.keys(clean))
  if (
    /TOKEN|KEY|SECRET|PASSWORD|DATABASE_URL|QODER_|IKAWN_|JUSTONEAPI_|ARK_/.test(
      key,
    )
  )
    delete clean[key];
const tests = spawnSync(process.execPath, ['scripts/run-tests.mjs'], {
  env: clean,
  encoding: 'utf8',
  maxBuffer: 8 * 1024 * 1024,
});
check(tests.status === 0, 'offline suite (run npm test for diagnostics)');
console.log('PASS S14, M34–M36, redaction, Qoder, offline suite');
console.log(
  tests.stdout
    .split(/\r?\n/)
    .filter((line) => /^(?:ℹ|#) (tests|pass|fail|skipped) /.test(line))
    .join('\n'),
);
const available = await new Promise((resolve) => {
  const socket = createConnection({
    host: '127.0.0.1',
    port: a.postgresPort,
    timeout: 1500,
  });
  const finish = (value) => {
    socket.destroy();
    resolve(value);
  };
  socket
    .once('connect', () => finish(true))
    .once('error', () => finish(false))
    .once('timeout', () => finish(false));
});
console.log(
  available
    ? 'Postgres TCP reachable; identity and migration still require separate verification'
    : 'SKIP DB integration: A port unavailable (offline check only)',
);
