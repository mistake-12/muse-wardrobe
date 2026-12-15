import test from 'node:test';
import assert from 'node:assert/strict';
import { zipSync } from 'fflate';
import {
  MUSE2_SKILL_NAMES,
  loadMuse2Skills,
  loadMuse2Skill,
  publishMuse2Skills,
} from './skill-publisher.mjs';
import {
  MUSE2_TOOL_NAMES,
  muse2Tools,
  lumiAgentDefinition,
  basicToolset,
} from './agent.mjs';
import { publicAgentEvent } from './public-events.mjs';
import {
  generateThreeTierOutfits,
  reviseOutfitLook,
  runDeepResearchWorkflow,
} from './lumi-engine.mjs';
import {
  mergeMemoryEntries,
  runDreamConsolidation,
  buildSeasonalReport,
  buildThreeMonthGrowthPlan,
  scoreStylePersonalityQuiz,
} from './memory-v2.mjs';
import * as cards from './cards.mjs';
import {
  validateGenerativeBlock,
  validateLumiReplyEnvelope,
  validateStyleProfile,
  validateOutfit,
  MEMORY_LAYERS,
  GENERATIVE_CARD_TYPES,
  ALLOWED_CARD_ACTIONS,
  QUIZ_REACTIONS,
} from '../domain/muse2.mjs';

test('nine allowlisted portable skills have clean headers, guarded paths and stable bytes', async () => {
  const skills = await loadMuse2Skills();
  assert.equal(skills.length, 9);
  assert.equal(new Set(skills.map((s) => s.fingerprint)).size, 9);
  assert.deepEqual(
    skills.map((s) => s.name),
    MUSE2_SKILL_NAMES,
  );
  for (const { name, files } of skills) {
    assert.equal(files.length, 1);
    assert.equal(files[0].path, name + '/SKILL.md');
    assert.ok(files[0].bytes.length <= 20000);
    const md = files[0].bytes.toString();
    assert.ok(md.startsWith('---\nname: ' + name + '\ndescription: '));
    assert.doesNotMatch(
      md,
      /\r|bearer\s+|api[_-]?key|(?:sk|pat|sat|ei)[_-][\w-]{12,}/i,
    );
    for (const word of ['explicit', 'inferred', 'owned', 'candidate_product'])
      assert.ok(md.includes(word));
    assert.ok([...MUSE2_TOOL_NAMES].some((t) => md.includes(t)));
  }
  await assert.rejects(loadMuse2Skill('../other'));
});
test('batch publisher verifies each archive and resumes without changing v1 journal or repeating writes', async () => {
  const journal = { skill: { status: 'v1' } },
    versions = {},
    checkpoints = [];
  let writes = 0;
  const client = {
    async list(path) {
      const v = versions[path.split('/')[2]];
      return v ? [v] : [];
    },
    async request(path, form) {
      if (form) {
        writes++;
        const name = form.get('display_title'),
          id = 'skill_' + name;
        const bytes = new Uint8Array(await form.get('files').arrayBuffer());
        versions[id] = {
          version: '31',
          name,
          skill_id: id,
          directory: name,
          archive: zipSync({ [name + '/SKILL.md']: bytes }),
        };
        return { id, latest_version: '31' };
      }
      const v = versions[path.split('/')[2]];
      return path.endsWith('content') ? v.archive : v;
    },
  };
  const args = {
    client,
    journal,
    persist: async () => checkpoints.push(structuredClone(journal)),
  };
  const bindings = await publishMuse2Skills(args);
  assert.deepEqual(await publishMuse2Skills(args), bindings);
  assert.equal(writes, 9);
  assert.equal(journal.skill.status, 'v1');
  assert.equal(
    checkpoints[0].skills[MUSE2_SKILL_NAMES[0]].status,
    'dispatching',
  );
  assert.ok(
    Object.values(journal.skills).every((s) => s.status === 'confirmed'),
  );
  const agent = lumiAgentDefinition('auto', { skillBindings: bindings });
  assert.deepEqual(agent.skills, bindings);
  assert.equal(agent.tools[0], basicToolset);
  assert.deepEqual(agent.tools.slice(1), muse2Tools);
  assert.throws(() =>
    lumiAgentDefinition('auto', { skillBindings: bindings.slice(1) }),
  );
  assert.throws(() =>
    lumiAgentDefinition('auto', {
      skillBindings: bindings.map((s) => ({ ...s, version: 'latest' })),
    }),
  );
});
test('21 exact names, strict nested schemas and sanitized public tool inputs and outputs', () => {
  const names =
    'get_wardrobe create_outfit revise_outfit analyze_wardrobe compare_outfits create_tryon get_tryon_result open_realtime_tryon search_inspirations read_inspiration search_products get_product_detail get_trends get_size_chart recommend_size compare_fit get_style_profile save_preference get_style_report create_schedule manage_schedule'.split(
      ' ',
    );
  assert.deepEqual([...MUSE2_TOOL_NAMES], names);
  function check(schema) {
    if (schema.type === 'array') check(schema.items);
    if (schema.type !== 'object') return;
    assert.equal(schema.additionalProperties, false);
    for (const name of schema.required) assert.ok(schema.properties[name]);
    for (const [name, child] of Object.entries(schema.properties)) {
      if (name.endsWith('_fen')) {
        assert.equal(child.type, 'integer');
        assert.equal(child.minimum, 0);
      }
      check(child);
    }
  }
  assert.equal(muse2Tools.length, 21);
  for (const tool of muse2Tools) {
    assert.equal(tool.type, 'custom');
    assert.match(tool.description, /[一-龥]/);
    check(tool.input_schema);
    const payload = { ok: true, api_key: 'hidden', reasoning: 'hidden' };
    const event = publicAgentEvent({
      id: 'evt',
      type: 'agent.custom_tool_use',
      name: tool.name,
      input: payload,
    });
    assert.deepEqual(event.input, { ok: true });
    const result = publicAgentEvent(
      {
        id: 'result',
        type: 'user.custom_tool_result',
        content: [{ type: 'text', text: JSON.stringify(payload) }],
      },
      tool.name,
    );
    assert.deepEqual(JSON.parse(result.content[0].text), { ok: true });
  }
});
const wardrobe = [
  {
    id: 'shirt',
    category: 'top',
    name: '白衬衫',
    color: '白',
    purchase_price_fen: 10001,
  },
  {
    id: 'knit',
    category: 'top',
    name: '红针织',
    color: '红',
    purchase_price_fen: 34000,
  },
  { id: 'pants', category: 'bottom', name: '牛仔裤', color: '#223366' },
  { id: 'shoes', category: 'shoes', name: '运动鞋', color: '黑' },
  { id: 'old', category: 'coat', name: '旧外套', lifecycle_state: 'archived' },
  { id: 'dirty', category: 'bag', lifecycle_state: 'care' },
];
const bag = {
  id: 'candidate',
  category: 'bag',
  title: '棕色包',
  price_fen: 19901,
};
const input = {
  wardrobe,
  candidateProducts: [bag, { ...bag, id: 'unknown', price_fen: null }],
  maxAddedBudgetFen: 19901,
  lockedSlots: { bottom: 'pants' },
};
test('three validated proposals, locks and concrete additional owned combinations under a fen cap', () => {
  const { outfits, trace, blocks, envelope } = generateThreeTierOutfits(input);
  assert.equal(trace.length, 9);
  assert.deepEqual(blocks, envelope.blocks);
  assert.deepEqual(
    outfits.map((o) => o.tier),
    ['safe', 'breakthrough', 'advanced'],
  );
  const [safe, fresh, mixed] = outfits;
  assert.notDeepEqual(safe.items, fresh.items);
  assert.equal(safe.added_budget_fen, 0);
  assert.ok(safe.items.every((i) => i.source === 'owned'));
  for (const o of outfits) {
    assert.deepEqual(
      o,
      validateOutfit(o, {
        ownedGarmentIds: ['shirt', 'knit', 'pants', 'shoes'],
        requiredLockedSlots: input.lockedSlots,
      }),
    );
    assert.deepEqual(o.locked_slots, ['bottom']);
  }
  assert.equal(mixed.candidate_count, 1);
  assert.equal(mixed.items.at(-1).source, 'candidate_product');
  assert.equal(mixed.added_budget_fen, 19901);
  assert.equal(mixed.unlocked_combinations_count, 1);
  assert.deepEqual(mixed.unlocked_evidence[0].garment_ids, [
    'knit',
    'pants',
    'shoes',
  ]);
  assert.match(mixed.unlocked_evidence[0].title, /棕色包/);
  assert.equal(blocks[2].data.outfits[0].added_budget_display, '¥199.01');
  assert.equal(
    generateThreeTierOutfits({ ...input, maxAddedBudgetFen: 19900 })
      .unavailable[0].tier,
    'advanced',
  );
  assert.throws(() =>
    generateThreeTierOutfits({ ...input, maxAddedBudgetFen: 1.2 }),
  );
  assert.throws(() =>
    generateThreeTierOutfits({ ...input, lockedSlots: { coat: 'old' } }),
  );
  assert.equal(generateThreeTierOutfits().outfits.length, 0);
});
test('single revision protects untouched slots and recalculates costs and evidence', () => {
  const outfit = generateThreeTierOutfits(input).outfits[2];
  const args = {
    outfit,
    wardrobe,
    swapSlot: 'bag',
    replacementItem: {
      source: 'candidate_product',
      ref_id: 'other',
      price_fen: 88,
    },
  };
  const changed = reviseOutfitLook(args);
  assert.equal(changed.added_budget_fen, 88);
  assert.equal(changed.parent_revision, outfit.revision);
  assert.equal(changed.revision, outfit.revision + 1);
  assert.deepEqual(changed.locked_slots, ['top', 'bottom', 'shoes']);
  assert.equal(changed.unlocked_combinations_count, 0);
  assert.equal(outfit.added_budget_fen, 19901);
  assert.throws(
    () => reviseOutfitLook({ ...args, swapSlot: 'bottom' }),
    /锁定/,
  );
  assert.throws(() =>
    reviseOutfitLook({
      ...args,
      replacementItem: { source: 'owned', ref_id: 'other' },
    }),
  );
});
test('research cites unique samples, price range and a validated report with all four card types', () => {
  const note = {
    id: 'n',
    author: { name: '小夏' },
    title: '城市日常',
    url: 'https://www.xiaohongshu.com/explore/n?private=1',
  };
  const { stages, report, envelope } = runDeepResearchWorkflow({
    ...input,
    topic: '极简通勤',
    inspirations: [note, note],
  });
  assert.deepEqual(stages, [
    'scope_defined',
    'community_samples_gathered',
    'wardrobe_mapped',
    'products_matched',
    'report_synthesized',
  ]);
  assert.equal(report.sample_count, 1);
  assert.match(report.community_summary, /小夏/);
  assert.doesNotMatch(JSON.stringify(envelope), /private/);
  assert.equal(report.price_band_fen.min_fen, 19901);
  assert.ok(report.owned_garment_ids.includes('shirt'));
  assert.ok(
    report.style_definition &&
      report.core_items.length &&
      report.personalized_looks.length,
  );
  assert.deepEqual(
    new Set(envelope.blocks.map((b) => b.type)),
    new Set(['ReportCard', 'InspirationCard', 'ProductCard', 'OutfitCard']),
  );
  assert.deepEqual(validateLumiReplyEnvelope(envelope), envelope);
});
const fact = {
  id: 'color',
  layer: 'explicit_preference',
  kind: 'explicit',
  statement: '不喜欢红色',
};
const guess = {
  ...fact,
  kind: 'inferred',
  statement: '喜欢红色',
  confidence: 0.6,
  evidence_refs: ['look'],
};
test('inferences cannot edit or revoke facts, confirmations retain evidence, rejections stick, scopes expire', () => {
  for (const status of ['active', 'revoked', 'superseded']) {
    assert.equal(
      mergeMemoryEntries([fact], [{ ...guess, status }])[0].statement,
      fact.statement,
    );
  }
  const [confirmed] = mergeMemoryEntries([guess], [fact]);
  assert.equal(confirmed.status, 'active');
  assert.deepEqual(confirmed.evidence_refs, ['look']);
  const revoked = mergeMemoryEntries(
    [guess],
    [{ ...guess, status: 'revoked' }],
  );
  assert.equal(mergeMemoryEntries(revoked, [guess])[0].status, 'revoked');
  assert.throws(() => mergeMemoryEntries([], [{ ...guess, confidence: null }]));
  const old = { ...fact, observed_at: '2000-01-01' };
  assert.deepEqual(
    mergeMemoryEntries(
      [],
      ['session_only', 'seasonal', 'persistent'].map((scope) => ({
        ...old,
        scope,
        id: scope,
      })),
    ).map((e) => e.status),
    ['superseded', 'superseded', 'active'],
  );
});
const wearFeedback = [
  { id: 'a', garment_ids: ['shirt', 'pants'], actually_worn: true },
  { id: 'b', garment_ids: ['shirt'], actually_worn: true },
  { id: 'c', garment_ids: ['knit'], actually_worn: false },
];
test('Dream validates all five layers, owner and consent, evidence, palette, formulas and DNA', () => {
  const profile = runDreamConsolidation({
    ownerId: 'me',
    existingProfile: { memories: [fact] },
    wardrobe,
    wearFeedback,
    conversations: [
      { id: 'c', role: 'user', text: '喜欢衬衫' },
      { owner_id: 'someone', text: 'ignored' },
      { text: 'ignored', consent_to_memory: false },
    ],
  });
  assert.deepEqual(profile, validateStyleProfile(profile));
  assert.deepEqual(
    new Set(profile.memories.map((m) => m.layer)),
    new Set(MEMORY_LAYERS),
  );
  assert.doesNotMatch(JSON.stringify(profile), /ignored/);
  assert.ok(
    profile.memories
      .filter((e) => e.kind === 'inferred')
      .every(
        (e) =>
          e.evidence_refs.length &&
          e.confidence > 0 &&
          e.status === 'pending_confirmation',
      ),
  );
  assert.equal(profile.style_dna.length, 5);
  assert.equal(profile.representative_palette[0].hex, '#FFFFFF');
  assert.equal(profile.signature_garments[0], 'shirt');
  assert.ok(profile.common_formulas.length && profile.last_dream_at);
  assert.throws(() =>
    runDreamConsolidation({ ownerId: 'other', existingProfile: profile }),
  );
});
test('quiz distinguishes boundaries, seasonal report counts actual wear, growth milestones include buying checks', () => {
  const { profile, card } = scoreStylePersonalityQuiz(
    QUIZ_REACTIONS.map((reaction, id) => ({
      id,
      style_tag: ['极简通勤', '山系', '复古', '都市机能', '日系休闲'][id],
      reaction,
    })),
  );
  assert.equal(card.type, 'MemoryCard');
  assert.equal(profile.memories.length, 5);
  assert.match(profile.memories[2].statement, /好看但不适合我/);
  assert.ok(profile.style_dna[0].score > profile.style_dna[3].score);
  const seasonal = buildSeasonalReport({ wardrobe, wearFeedback });
  assert.equal(seasonal.card.type, 'ReportCard');
  assert.equal(seasonal.report.best_cost_per_wear.cost_per_wear_fen, 5001);
  assert.equal(seasonal.report.top_garments[0].wear_count, 2);
  assert.equal(seasonal.report.unworn_purchases[0].garment_id, 'knit');
  const plan = buildThreeMonthGrowthPlan({ styleProfile: profile, wardrobe });
  assert.deepEqual(
    plan.milestones.map((m) => m.phase),
    ['Week 1', 'Month 1', 'Month 2', 'Month 3'],
  );
  assert.ok(plan.milestones.every((m) => m.practice && m.smart_buy_checkpoint));
});
test('all eleven card factories validate, use allowed actions and reject fractional amounts', () => {
  const blocks = GENERATIVE_CARD_TYPES.map((type) => {
    const card = cards['build' + type]({
      id: 'entity',
      evidence_refs: ['source', 'source', ''],
      price_fen: 1234,
    });
    assert.equal(card.type, type);
    assert.equal(card.entity_ref, 'entity');
    assert.deepEqual(card.evidence_refs, ['source']);
    assert.ok(
      card.actions.length &&
        card.actions.every(
          (a) => a.label && ALLOWED_CARD_ACTIONS.includes(a.id),
        ),
    );
    assert.deepEqual(card, validateGenerativeBlock(card));
    return card;
  });
  assert.equal(
    cards.buildLumiReplyEnvelope({ replyId: 'r', turnId: 't', blocks }).blocks
      .length,
    11,
  );
  assert.throws(() => cards.buildProductCard({ price_fen: 1.5 }));
});

test('partial confirmation promotes a guess and Dream never revives a dismissed observation', () => {
  const [confirmed] = mergeMemoryEntries(
    [guess],
    [{ id: guess.id, kind: 'explicit', status: 'active' }],
  );
  assert.equal(confirmed.statement, guess.statement);
  assert.equal(confirmed.scope, 'persistent');
  assert.equal(confirmed.expires_at, null);
  const profile = runDreamConsolidation({ ownerId: 'me', wardrobe });
  profile.memories = mergeMemoryEntries(profile.memories, [
    { id: 'closet:palette', kind: 'explicit', status: 'revoked' },
  ]);
  const next = runDreamConsolidation({
    ownerId: 'me',
    wardrobe,
    existingProfile: profile,
  });
  assert.equal(
    next.memories.find((m) => m.id === 'closet:palette').status,
    'revoked',
  );
});
test('seasonal statistics join outfit snapshots without counting declined or duplicate wear', () => {
  const outfits = ['a', 'b', 'c'].map((id) => ({
    id,
    worn_date: id === 'c' ? '2026-03-01' : '2026-09-10',
    snapshot: { slots: { top: { ref_id: 'shirt', source: 'wardrobe' } } },
  }));
  const feedback = [
    { outfit_id: 'a', actually_worn: true },
    { outfit_id: 'b', actually_worn: false },
  ];
  const { report } = buildSeasonalReport({
    outfits,
    wardrobe,
    wearFeedback: feedback,
  });
  assert.equal(report.outfits_worn_count, 1);
  assert.equal(report.top_garments[0].wear_count, 1);
});

test('a second candidate only fills a missing slot within the exact remaining budget', () => {
  const coat = {
    id: 'coat',
    category: 'coat',
    title: '薄外套',
    price_fen: 100,
  };
  const args = {
    ...input,
    candidateProducts: [...input.candidateProducts, coat],
  };
  const { outfits } = generateThreeTierOutfits({
    ...args,
    maxAddedBudgetFen: 20001,
  });
  assert.equal(outfits[2].candidate_count, 2);
  assert.equal(outfits[2].added_budget_fen, 20001);
  assert.equal(
    generateThreeTierOutfits({ ...args, maxAddedBudgetFen: 20000 }).outfits[2]
      .candidate_count,
    1,
  );
  assert.ok(outfits[2].unlocked_evidence[0].title.includes(coat.title));
});
test('Dream retains explicit quiz boundaries when later batches contain only clothing observations', () => {
  const { profile } = scoreStylePersonalityQuiz([
    { id: 'q', style: '极简通勤', reaction: 'pretty_not_me' },
  ]);
  const next = runDreamConsolidation({ existingProfile: profile, wardrobe });
  assert.ok(next.style_dna[0].score < 50);
});
