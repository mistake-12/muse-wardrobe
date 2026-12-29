import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { lumiAgentDefinition } from '../packages/qoder/agent.mjs';
import { forwardTransport, checkedId } from '../packages/qoder/forward.mjs';
import {
  PublishClient,
  loadMuse2Skills,
  publishMuse2Skills,
} from '../packages/qoder/skill-publisher.mjs';
import { digest } from '../packages/db/index.mjs';

const name = 'muse-lumi-forward-v2';
const packages = await loadMuse2Skills();
if (!process.argv.includes('--execute')) {
  console.log({ name, skills: packages.map((pkg) => pkg.name), execute: false });
  process.exit(0);
}
process.loadEnvFile();
const token = process.env.QODER_ACCESS_TOKEN;
if (!token) throw new Error('Missing QODER_ACCESS_TOKEN');
const client = new PublishClient(token, forwardTransport());
const path = '.local/qoder-forward.json';
await mkdir('.local', { recursive: true });
const journal = JSON.parse(
  await readFile(path, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '{}';
    throw error;
  }),
);
async function persist() {
  await writeFile(path + '.tmp', JSON.stringify(journal, null, 2), { mode: 0o600 });
  await rename(path + '.tmp', path);
}
async function resource(kind, prefix, definition) {
  const saved = journal[kind];
  if (saved?.id) return client.request('/' + kind + '/' + checkedId(saved.id, prefix));
  const matches = (await client.list('/' + kind)).filter((row) => row.name === definition.name);
  if (matches.length > 1 || (!matches.length && saved?.pending))
    throw new Error('Reconcile Forward ' + kind + ' before continuing');
  journal[kind] = { pending: true };
  await persist();
  let resource;
  try {
    resource = matches[0] ?? (await client.request('/' + kind, definition));
  } catch (error) {
    if (error.uncertain === false) {
      delete journal[kind];
      await persist();
    }
    throw error;
  }
  journal[kind] = { id: checkedId(resource.id, prefix) };
  await persist();
  return client.request('/' + kind + '/' + resource.id);
}
const env = await resource('environments', 'env_', {
  name: name + '-env',
  config: { type: 'cloud' },
});
const skills = await publishMuse2Skills({ client, journal, persist });
const definition = lumiAgentDefinition(process.env.QODER_MODEL || 'auto', {
  skillBindings: skills,
});
const desired = {
  ...definition,
  name,
  environment_id: env.id,
  tools: [
    { type: 'agent_toolset_20260401', enabled_tools: ['Read', 'Glob', 'Grep'] },
    ...definition.tools.filter((tool) => tool.type === 'custom'),
  ],
  system:
    definition.system +
    '\n每日搭配、每周买手及长期委托请仅通过 create_schedule 和 manage_schedule 管理，应用会同步到原生 Schedule。定时执行时不要再创建计划。仅使用当前身份的记忆。',
};
const remote = await resource('templates', 'tmpl_', desired);
const custom = (tools) =>
  tools
    .filter((tool) => tool.type === 'custom')
    .sort((left, right) => left.name.localeCompare(right.name));
const pins = (list) => list.map((item) => [item.skill_id, item.version]).sort();
if (
  remote.name !== name ||
  remote.system !== desired.system ||
  remote.environment_id !== env.id ||
  digest(custom(remote.tools)) !== digest(custom(desired.tools)) ||
  digest(pins(remote.skills)) !== digest(pins(skills))
)
  throw new Error('Forward Template readback mismatch');
console.log({
  template: remote.id,
  environment: env.id,
  custom: custom(remote.tools).length,
  skills: remote.skills.length,
});
