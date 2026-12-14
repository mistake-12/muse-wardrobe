import test from 'node:test';
import assert from 'node:assert/strict';
import { configFromEnv } from './config.mjs';
import { agentDefinition, agentPatch } from '../qoder/agent.mjs';
import { publicAgentEvent } from '../qoder/public-events.mjs';

const base = {
  MUSE_ARCH_ID: 'arch-a',
  MUSE_ENV_GUARD: 'MUSE_ARCH_A_ISOLATED',
  SESSION_SECRET: 'test-session-secret-32-characters',
  DATABASE_URL: 'postgres://muse_a:fixture@127.0.0.1:56432/muse_a',
};
for (const [key, value] of [
  ['MUSE_ARCH_ID', undefined],
  ['MUSE_ENV_GUARD', 'wrong'],
  ['VITE_PORT', '5179'],
  ['API_PORT', '8787'],
  ['POSTGRES_PORT', '55432'],
  ['COMPOSE_PROJECT_NAME', 'muse-local'],
  ['AUTH_COOKIE_NAME', 'muse_session'],
  ['TASK_NAMESPACE', 'muse'],
  ['APP_ORIGINS', 'http://localhost:5179'],
  ['DATABASE_URL', base.DATABASE_URL.replace('56432', '55432')],
  ['DATABASE_URL', base.DATABASE_URL.slice(0, -2)],
  ['TEST_DATABASE_URL', base.DATABASE_URL.replace(/\/muse_a$/, '/muse_test')],
  ['DATABASE_URL', base.DATABASE_URL + '?port=55432'],
  ['DATABASE_URL', base.DATABASE_URL + '?dbname=muse'],
  ['SEARCH_PROVIDER', 'everyinfra'],
  ['REALTIME_TRYON_PROVIDER', 'decart'],
  ['QODER_RESOURCE_PREFIX', 'muse'],
  ['QODER_AGENT_NAME', 'muse-stylist-v1'],
  ['QODER_ENVIRONMENT_NAME', 'muse-local-dev'],
  ['QODER_SKILL_NAME', 'muse-style-discovery'],
])
  test('S14 reject ' + key + ' ' + String(value).split('/').at(-1), () => {
    assert.throws(() => configFromEnv({ ...base, [key]: value }), /arch-a/i);
  });
test('refuse foreign agent patch before publication', () => {
  const def = agentDefinition('auto', {
    skillBinding: { type: 'custom', skill_id: 'skill_x', version: '1' },
  });
  assert.throws(() => agentPatch({ name: 'muse-stylist-v1' }, def), /arch-a/);
});
test('URL and secret sentinels never reach public events', () => {
  const event = publicAgentEvent({
    type: 'agent.message',
    id: '1',
    content: [
      { type: 'text', text: 'https://example.invalid/?token=SENTINEL&x=1' },
    ],
  });
  assert.doesNotMatch(JSON.stringify(event), /token=|SENTINEL/i);
});

import { databaseTarget } from './isolation.mjs';
import { redactEvent, redactText } from './redact.mjs';
import { verifyDatabase, verifyRuntime } from '../db/index.mjs';
test('explicit test database and actual role/database checks', async () => {
  assert.throws(() => databaseTarget(base, true), /TEST_DATABASE_URL/);
  const url = base.DATABASE_URL.replace(/\/muse_a$/, '/muse_test_a');
  assert.equal(
    databaseTarget({ ...base, TEST_DATABASE_URL: url }, true).pathname,
    '/muse_test_a',
  );
  for (const path of [
    '/muse',
    '/muse_test',
    '/muse_a',
    '/muse_%74est_a',
    '/muse_test_a?host=other',
  ])
    assert.throws(() =>
      databaseTarget(
        {
          ...base,
          TEST_DATABASE_URL: base.DATABASE_URL.replace(/\/muse_a$/, path),
        },
        true,
      ),
    );
  const client = {
    query: async () => ({ rows: [{ db: 'muse', role: 'muse' }] }),
  };
  await assert.rejects(verifyDatabase(client, 'muse_a'), /arch-a/);
  await assert.rejects(verifyRuntime(client), /arch-a/);
});
test('sentinels removed from log strings, errors, nested events, IDs and query strings', (t) => {
  for (const key of [
    'JUSTONEAPI_TOKEN',
    'IKAWN_API_KEY',
    'QODER_ACCESS_TOKEN',
    'SESSION_SECRET',
  ]) {
    const old = process.env[key],
      value = 'FAKE-SENTINEL-' + key;
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
    process.env[key] = value;
    const message =
      'error ' +
      value +
      ' https://example.invalid/path?q=1&token=OTHER_SENTINEL&foo=42';
    const event = publicAgentEvent({
      id: value,
      type: 'agent.message',
      content: [{ type: 'text', text: message }],
    });
    const data = redactEvent({
      [key]: value,
      nested: [message],
      error: new Error(message),
    });
    assert.doesNotMatch(
      JSON.stringify({ event, data, log: redactText(message) }),
      /SENTINEL|token=|example.invalid/,
    );
  }
});

import { Worker } from '../../apps/worker/runtime.mjs';
test('foreign queued task cannot substitute a Qoder binding', async () => {
  const worker = new Worker({
    config: {
      archId: 'arch-a',
      agentId: 'agent_a',
      agentVersion: 1,
      environmentId: 'env_a',
    },
    qoder: {},
  });
  await assert.rejects(
    worker.styling({
      input_snapshot: {
        qoder: {
          agentId: 'agent_other',
          agentVersion: 1,
          environmentId: 'env_a',
        },
      },
    }),
    { code: 'arch_mismatch' },
  );
});

import { spawnSync } from 'node:child_process';
test('S14 executable entry points abort on mismatched identity before opening services', () => {
  for (const entry of [
    'apps/api/main.mjs',
    'apps/worker/main.mjs',
    'packages/db/migrate.mjs',
    'packages/db/seed.mjs',
    'scripts/dev-full.mjs',
    'scripts/test-db.mjs',
    'scripts/qoder-setup.mjs',
  ]) {
    const result = spawnSync(process.execPath, [entry], {
      env: { ...process.env, ...base, MUSE_ENV_GUARD: 'wrong' },
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.equal(result.status, 1, entry);
    assert.match(
      result.stderr,
      /arch-a isolation mismatch: MUSE_ENV_GUARD/,
      entry,
    );
  }
});
