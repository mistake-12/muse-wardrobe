import { existsSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';

export const identity = Object.freeze({
  archId: 'arch-a',
  buildId: 'arch-a-i0-v1',
  taskNamespace: 'muse-arch-a',
  realtimeTryOnProvider: 'ikawn',
  searchProvider: 'justoneapi',
});
export const authCookie = 'muse_arch_a_session',
  csrfCookie = 'muse_arch_a_csrf';
function reject(key) {
  throw new Error('arch-a isolation mismatch: ' + key);
}
function port(value, key) {
  if (
    !/^[1-9]\d{0,4}$/.test(value) ||
    +value > 65535 ||
    [5179, 8787, 55432].includes(+value)
  )
    reject(key);
  return Number(value);
}
function parseURL(value, key) {
  try {
    return new URL(value);
  } catch {
    reject(key);
  }
}
export function databaseTarget(env, test = false) {
  const key = test ? 'TEST_DATABASE_URL' : 'DATABASE_URL';
  if (!env[key]) reject(key + ' required');
  const url = parseURL(env[key], key);
  const name = url.pathname.slice(1);
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    url.hostname !== '127.0.0.1' ||
    url.username !== 'muse_a' ||
    !url.password ||
    url.search ||
    url.hash ||
    port(url.port, key) !== port(env.POSTGRES_PORT ?? 56432, 'POSTGRES_PORT') ||
    (test
      ? !/^muse_test_a(?:_[a-z0-9_]+)?$/.test(name) ||
        name.length > 63 ||
        name !== (env.POSTGRES_TEST_DB ?? name)
      : name !== 'muse_a')
  )
    reject(key);
  return url;
}
export function resourceNames(env = process.env) {
  const prefix = env.QODER_RESOURCE_PREFIX ?? 'muse-arch-a';
  if (!/^muse-arch-a(?:-[a-z0-9]+)*$/.test(prefix))
    reject('QODER_RESOURCE_PREFIX');
  const names = {
    agent: prefix + '-stylist-v1',
    environment: prefix + '-local-dev',
    skill: prefix + '-style-discovery',
  };
  for (const [kind, name] of Object.entries(names)) {
    const key = 'QODER_' + kind.toUpperCase() + '_NAME';
    if ((env[key] ?? name) !== name) reject(key);
  }
  return names;
}
export function assertResource(actual, expected) {
  if (
    typeof actual !== 'string' ||
    !actual.startsWith('muse-arch-a-') ||
    actual !== expected
  )
    reject('Qoder resource name');
}
function localPath(value, key) {
  const root = realpathSync(process.cwd()) + sep;
  let path = resolve(value);
  if (!path.startsWith(root + '.local' + sep + 'arch-a' + sep)) reject(key);
  while (!existsSync(path)) path = dirname(path);
  if (realpathSync(path) !== path) reject(key);
}
export function assertIsolation(env) {
  if (env.MUSE_ARCH_ID !== identity.archId) reject('MUSE_ARCH_ID');
  if (env.MUSE_ENV_GUARD !== 'MUSE_ARCH_A_ISOLATED') reject('MUSE_ENV_GUARD');
  const vitePort = port(env.VITE_PORT ?? 5279, 'VITE_PORT'),
    apiPort = port(env.API_PORT ?? 8887, 'API_PORT'),
    postgresPort = port(env.POSTGRES_PORT ?? 56432, 'POSTGRES_PORT');
  if (new Set([vitePort, apiPort, postgresPort]).size !== 3)
    reject('port collision');
  if (env.PORT) port(env.PORT, 'PORT');
  const viteHost = env.VITE_HOST ?? '127.0.0.1',
    apiHost = env.API_HOST ?? '127.0.0.1';
  for (const host of [viteHost, apiHost])
    if (!['127.0.0.1', 'localhost', '0.0.0.0'].includes(host)) reject('host');
  const project = env.COMPOSE_PROJECT_NAME ?? 'muse-a';
  if (!/^muse-a(?:-[a-z0-9]+)*$/.test(project)) reject('COMPOSE_PROJECT_NAME');
  for (const [key, value] of Object.entries({
    AUTH_COOKIE_NAME: authCookie,
    CSRF_COOKIE_NAME: csrfCookie,
    TASK_NAMESPACE: identity.taskNamespace,
    POSTGRES_USER: 'muse_a',
    POSTGRES_DB: 'muse_a',
    POSTGRES_HOST: '127.0.0.1',
    SEARCH_PROVIDER: identity.searchProvider,
    REALTIME_TRYON_PROVIDER: identity.realtimeTryOnProvider,
    JUSTONEAPI_BASE_URL: 'https://api.justoneapi.com',
    IKAWN_BASE_URL: 'https://api.ikawn.com/v1',
  }))
    if ((env[key] ?? value) !== value) reject(key);
  if (
    env.POSTGRES_TEST_DB &&
    !/^muse_test_a(?:_[a-z0-9_]+)?$/.test(env.POSTGRES_TEST_DB)
  )
    reject('POSTGRES_TEST_DB');
  for (const origin of [
    env.APP_ORIGIN,
    ...(env.APP_ORIGINS ?? '').split(','),
  ].filter(Boolean)) {
    const url = parseURL(origin.trim(), 'APP_ORIGIN');
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.origin !== origin.trim()
    )
      reject('APP_ORIGIN');
    if (url.port) port(url.port, 'APP_ORIGIN');
  }
  localPath(env.MEDIA_ROOT ?? '.local/arch-a/media', 'MEDIA_ROOT');
  localPath(env.LOG_ROOT ?? '.local/arch-a/logs', 'LOG_ROOT');
  if (env.CACHE_PREFIX && !env.CACHE_PREFIX.startsWith('muse-arch-a:'))
    reject('CACHE_PREFIX');
  if (env.DATABASE_URL !== undefined) databaseTarget(env);
  if (env.TEST_DATABASE_URL !== undefined) databaseTarget(env, true);
  resourceNames(env);
  return {
    ...identity,
    vitePort,
    viteHost,
    apiHost,
    apiPort,
    postgresPort,
    project,
  };
}
