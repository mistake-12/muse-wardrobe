import { spawnSync } from 'node:child_process';
import { assertIsolation } from './isolation.mjs';
export function verifyCompose(docker, env) {
  const a = assertIsolation(env);
  const result = spawnSync(
    docker,
    [
      'compose',
      '-f',
      'compose.yaml',
      '-p',
      a.project,
      'config',
      '--format',
      'json',
    ],
    { encoding: 'utf8', env },
  );
  if (result.status !== 0) throw new Error('arch-a Compose config unavailable');
  const c = JSON.parse(result.stdout),
    db = c.services.postgres,
    p = db.ports[0];
  if (
    c.name !== a.project ||
    Object.keys(c.services).length !== 1 ||
    db.ports.length !== 1 ||
    p.host_ip !== '127.0.0.1' ||
    +p.published !== a.postgresPort ||
    p.target !== 5432 ||
    db.environment.POSTGRES_USER !== 'muse_a' ||
    db.environment.POSTGRES_DB !== 'muse_a' ||
    db.volumes.length !== 1 ||
    db.volumes[0].source !== 'muse-a-postgres' ||
    c.volumes['muse-a-postgres'].name !== 'muse-a-postgres'
  )
    throw new Error('arch-a Compose isolation mismatch');
}
