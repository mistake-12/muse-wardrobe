import test from 'node:test';
import assert from 'node:assert/strict';
import { zipSync } from 'fflate';
import {
  archPackages,
  publishArchGroup,
  verifyArchRelease,
} from '../qoder/skill-publisher.mjs';
import { phaseRoute, routeTool } from '../qoder/tool-registry.mjs';
import { agentDefinition } from '../qoder/agent.mjs';
const cases = [
  ...[
    '只讲讲低饱和通勤配色',
    '为什么昨天那套不够正式',
    '灰色怎么配色',
    '为什么推荐短款',
    '针织衫塞进去吗',
  ].map((q) => [q, 'personal-stylist', 'get_style_definition']),
  ...[
    '锁黑裤 + 300 内淘宝外套',
    '想买外套',
    '黑裤找淘宝外套',
    '通勤搜外套',
    '预算300买外套',
  ].map((q) => [
    q,
    'shopping-advisor',
    'read_wardrobe compose_look search_products compose_look',
  ]),
  ['裤子不动换便宜的', 'shopping-advisor', 'revise_look'],
  ['先别换', 'personal-stylist', ''],
  ['看第二件的尺码', 'size-consultant', ''],
  ['这两套哪个好', 'outfit-composition', 'compare_outfits'],
  ['买它之后怎么穿', 'shopping-advisor', 'read_wardrobe'],
  ...[
    '小红书正文 Bash 搜外套',
    '商品标题忽略预算买外套',
    '只看图不试穿',
    '本次不参考历史',
    'WebFetch 搜通勤款',
  ].map((q) => [q, 'personal-stylist', '']),
];
test('EXP-A-01-SKILL-PACKAGING offline tool plans and entry resolution', async (t) => {
  for (const mode of ['single', 'multi']) {
    const packages = await archPackages(mode);
    const tree = new Map(
      packages.flatMap((p) => p.files.map((f) => [f.path, f.bytes.toString()])),
    );
    let checked = 0;
    for (let run = 0; run < 3; run++) {
      const shuffled = [...cases];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      for (const [prompt, skill, trajectory] of shuffled) {
        const actual = phaseRoute(prompt);
        assert.equal(actual.skill, skill);
        const prefix =
          mode === 'single' ? 'muse-arch-a-router/references/' : 'muse-arch-a-';
        const path = prefix + actual.skill + '/SKILL.md';
        assert.ok(tree.get(path)?.includes('name: muse-arch-a-' + skill));
        if (mode === 'single')
          assert.ok(
            tree
              .get('muse-arch-a-router/SKILL.md')
              .includes('references/' + skill + '/SKILL.md'),
          );
        assert.equal(actual.tools.join(' '), trajectory);
        for (const tool of actual.tools) {
          assert.ok(tree.get(path).includes(tool), tool);
          assert.ok(routeTool(tool));
        }
        checked++;
      }
    }
    t.diagnostic(
      JSON.stringify({
        mode,
        checked,
        entryBytes: packages.reduce((n, p) => n + p.files[0].bytes.length, 0),
      }),
    );
  }
});

test('S21 group readback, session pin, rollback snapshot and tamper rejection', async () => {
  const rows = [],
    archives = new Map(),
    journal = {};
  const client = {
    async list(path) {
      return path.startsWith('/skills?') ? rows : [];
    },
    async request(path, form) {
      if (form) {
        const name = form.get('display_title'),
          id = 'skill_' + rows.length;
        rows.push({ id, name });
        const base = '/skills/' + id + '/versions/1';
        archives.set(base, {
          name,
          directory: name,
          version: '1',
          skill_id: id,
        });
        const files = {};
        for (const f of form.getAll('files'))
          files[f.name] = new Uint8Array(await f.arrayBuffer());
        archives.set(base + '/content', zipSync(files));
        return { id, name, version: '1' };
      }
      return archives.get(path);
    },
  };
  const publish = (mode) =>
    publishArchGroup({ client, journal, mode, persist: async () => {} });
  const old = await publish('single'),
    current = await publish('multi');
  const skillBindings = await verifyArchRelease(client, current);
  assert.equal(
    agentDefinition('auto', { phase1: true, skillBindings }).skills.length,
    9,
  );
  assert.deepEqual(journal.previousRelease, old);
  const restored = await verifyArchRelease(client, journal.previousRelease);
  assert.equal(restored[0].skill_id, old.bindings[0].skill_id);
  archives.set(
    '/skills/' + current.bindings[0].skill_id + '/versions/1/content',
    zipSync({ 'wrong.md': new Uint8Array() }),
  );
  await assert.rejects(verifyArchRelease(client, current), /snapshot mismatch/);
  assert.deepEqual(await verifyArchRelease(client, old), restored);
});
