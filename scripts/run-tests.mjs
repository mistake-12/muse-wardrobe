import { readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
const files = [];
async function visit(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) await visit(path);
    else if (
      entry.name.endsWith('.test.mjs') ||
      path.endsWith('/evals/eval.mjs')
    )
      files.push(path);
  }
}
for (const directory of ['apps', 'src', 'server', 'packages', 'skills'])
  await visit(directory);
if (
  files.filter((f) => f.includes('/skills-a/') && f.endsWith('/eval.mjs'))
    .length !== 9
)
  throw new Error('Expected all nine Arch A Skill evals');
files.push('scripts/check-arch-a-e2e.mjs');
const child = spawn(
  process.execPath,
  [
    '--experimental-strip-types',
    '--import',
    './packages/tryon-ikawn/offline-guard.mjs',
    '--test',
    ...files.sort(),
  ],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      IKAWN_LIVE_CALLS_ENABLED: 'false',
      JUSTONEAPI_LIVE_ENABLED: 'false',
    },
  },
);
child.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
