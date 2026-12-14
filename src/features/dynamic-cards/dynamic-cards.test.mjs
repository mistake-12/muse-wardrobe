import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as nodeModule from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { transformSync } = require('esbuild');

// Enable direct Node SSR testing of `.tsx` components and `.css` imports without temp files.
if (typeof nodeModule.registerHooks === 'function') {
  nodeModule.registerHooks({
    load(url, context, nextLoad) {
      if (url.endsWith('.css')) {
        return {
          format: 'module',
          shortCircuit: true,
          source: 'export default {};',
        };
      }
      if (url.endsWith('.tsx')) {
        const sourceText = readFileSync(fileURLToPath(url), 'utf8');
        const transformed = transformSync(sourceText, {
          loader: 'tsx',
          jsx: 'automatic',
          format: 'esm',
          target: 'es2022',
          sourcefile: fileURLToPath(url),
        });
        return {
          format: 'module',
          shortCircuit: true,
          source: transformed.code,
        };
      }
      return nextLoad(url, context);
    },
  });
}

const React = (await import('react')).default;
const { renderToStaticMarkup } = await import('react-dom/server');

const {
  CARD_LIFECYCLE_STATUSES,
  REGISTERED_CARD_TYPES,
} = await import('./types.ts');

const {
  buildUnknownCardFallback,
  computeSafePriceDelta,
  formatMinorPrice,
  isRegisteredActionId,
  isRegisteredCardType,
  resolveCandidateByVisualOrder,
  validateCardAction,
  validateSafeExternalUrl,
  validateSafeMediaUrl,
} = await import('./actionRegistry.ts');

const {
  CARD_FIXTURE_CATALOG,
  COMPARISON_DEGRADED_BASIS_MISMATCH,
  INSPIRATION_DEGRADED_TEXT_ONLY_M10,
  PHASE1_SEVEN_TURN_DEMO,
  SIZE_DEGRADED_AMBIGUOUS_AND_STALE_M21_M22,
  SIZE_NORMAL_NAVY_S08,
  TRYON_DEGRADED_CAMERA_DENIED_M16,
  TRYON_NORMAL_IKAWN_CONSENT_GATE,
  UNKNOWN_CARD_M36_REPLY,
} = await import('./fixtures.ts');

const { ReplyBlockRenderer } = await import('./ReplyBlockRenderer.tsx');
const { OutfitProposalABPrototype } = await import(
  './OutfitProposalABPrototype.tsx'
);

const HERE = path.dirname(fileURLToPath(import.meta.url));

function collectSourceFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|css|mjs)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test('all 11 card types have >=1 normal and >=1 degraded fixture and cover all 8 lifecycle states', () => {
  assert.equal(REGISTERED_CARD_TYPES.length, 11);
  assert.ok(
    CARD_FIXTURE_CATALOG.length >= 22,
    `Expected >=22 fixtures, got ${CARD_FIXTURE_CATALOG.length}`,
  );

  const seenStatuses = new Set();

  for (const cardType of REGISTERED_CARD_TYPES) {
    const normals = CARD_FIXTURE_CATALOG.filter(
      (f) => f.cardType === cardType && f.variant === 'normal',
    );
    const degradeds = CARD_FIXTURE_CATALOG.filter(
      (f) => f.cardType === cardType && f.variant === 'degraded',
    );
    assert.ok(
      normals.length >= 1,
      `Missing normal fixture for ${cardType}`,
    );
    assert.ok(
      degradeds.length >= 1,
      `Missing degraded fixture for ${cardType}`,
    );
  }

  for (const fixture of CARD_FIXTURE_CATALOG) {
    seenStatuses.add(fixture.status);
    assert.equal(fixture.reply.schemaVersion, 1);
    const html = renderToStaticMarkup(
      React.createElement(ReplyBlockRenderer, { reply: fixture.reply }),
    );
    assert.ok(
      html.includes(`data-card-type="${fixture.cardType}"`),
      `SSR output missing data-card-type for ${fixture.fixtureId}`,
    );
    assert.ok(
      html.includes(`data-card-status="${fixture.status}"`),
      `SSR output missing data-card-status for ${fixture.fixtureId}`,
    );
  }

  for (const requiredStatus of CARD_LIFECYCLE_STATUSES) {
    assert.ok(
      seenStatuses.has(requiredStatus),
      `Lifecycle status "${requiredStatus}" is not exercised in CARD_FIXTURE_CATALOG`,
    );
  }
});

test('actionRegistry strictly blocks unregistered actions, cross-card misuse, and missing sourceRef jumps', () => {
  assert.equal(isRegisteredCardType('OutfitCard'), true);
  assert.equal(isRegisteredCardType('ArbitraryHtmlCard'), false);
  assert.equal(isRegisteredActionId('adopt_outfit'), true);
  assert.equal(isRegisteredActionId('exec_bash'), false);

  // Unregistered action blocked
  const unregistered = validateCardAction('OutfitCard', {
    id: 'run_arbitrary_js',
    targetRef: 'lv-1',
  });
  assert.equal(unregistered.allowed, false);

  // Script-injected targetRef blocked
  const unsafeTarget = validateCardAction('OutfitCard', {
    id: 'compare',
    targetRef: 'javascript:alert(1)',
  });
  assert.equal(unsafeTarget.allowed, false);

  // Cross-card action mismatch blocked (e.g. confirm_memory on ProductCard)
  const wrongCard = validateCardAction('ProductCard', {
    id: 'confirm_memory',
    targetRef: 'p-navy-219',
  });
  assert.equal(wrongCard.allowed, false);

  // Missing sourceRef disables external link jump ("无来源禁跳转")
  const missingSourceLink = validateCardAction(
    'ProductCard',
    { id: 'open_source', targetRef: 'p-degraded-range' },
    null,
  );
  assert.equal(missingSourceLink.allowed, true);
  assert.equal(missingSourceLink.disabled, true);

  // Approved HTTPS Taobao link succeeds
  const validSourceLink = validateCardAction(
    'ProductCard',
    {
      id: 'open_source',
      targetRef: 'p-navy-219',
      externalUrl: 'https://item.taobao.com/item.htm?id=8091234765129',
    },
    null,
  );
  assert.equal(validSourceLink.allowed, true);
  assert.equal(validSourceLink.disabled, false);
  assert.equal(
    validSourceLink.safeExternalUrl,
    'https://item.taobao.com/item.htm?id=8091234765129',
  );
});

test('URL sanitizer enforces HTTPS, domain allowlists, zero tokens, and blocks api.ikawn.com / api.justoneapi.com', () => {
  assert.equal(
    validateSafeExternalUrl(
      'https://detail.tmall.com/item.htm?id=7845120938471',
      'product',
    ).valid,
    true,
  );
  assert.equal(
    validateSafeExternalUrl(
      'https://www.xiaohongshu.com/explore/675a91c2000000001e02f9a1',
      'inspiration',
    ).valid,
    true,
  );

  // HEIC normalization on xhscdn
  const xhsMedia = validateSafeExternalUrl(
    'https://sns-webpic-qc.xhscdn.com/20261215/abc/note/format/heic',
    'media',
  );
  assert.equal(xhsMedia.valid, true);
  assert.ok(xhsMedia.href.endsWith('/format/webp'));

  // Reject dangerous protocols, credentials, ports, loopback, unapproved hosts, leaked tokens, and direct provider APIs
  const rejectedCases = [
    ['http://item.taobao.com/item.htm?id=12345', 'product'],
    ['javascript:alert(document.cookie)', 'any_approved'],
    ['data:text/html,<script>alert(1)</script>', 'any_approved'],
    ['//item.taobao.com/item.htm?id=12345', 'product'],
    ['https://user:secret@item.taobao.com/item.htm?id=1', 'product'],
    ['https://item.taobao.com:8443/item.htm?id=1', 'product'],
    ['https://127.0.0.1/item.htm', 'any_approved'],
    ['https://localhost/explore/1', 'any_approved'],
    ['https://evil.example.org/item.htm?id=1', 'product'],
    ['https://item.taobao.com/item.htm?id=1&token=leaked123', 'product'],
    ['https://api.ikawn.com/v1/sessions', 'any_approved'],
    ['https://api.justoneapi.com/api/taobao/search-item-list/v2', 'any_approved'],
  ];

  for (const [badUrl, scope] of rejectedCases) {
    const res = validateSafeExternalUrl(badUrl, scope);
    assert.equal(res.valid, false, `Expected URL to be rejected: ${badUrl}`);
  }

  // First-party static asset check
  assert.equal(
    validateSafeMediaUrl('/assets/garments/trouser.png'),
    '/assets/garments/trouser.png',
  );
  assert.equal(validateSafeMediaUrl('/assets/../.env'), '');
  assert.equal(validateSafeMediaUrl('https://api.ikawn.com/frame.png'), '');
});

test('M36 unknown card type degrades safely to plain text summary and suppresses all unknown actions', () => {
  const fallback = buildUnknownCardFallback(UNKNOWN_CARD_M36_REPLY.blocks[1]);
  assert.equal(fallback.unrecognizedType, 'CreatorGroupBuyLiveCard');
  assert.equal(fallback.suppressedActionCount, 2);

  const html = renderToStaticMarkup(
    React.createElement(ReplyBlockRenderer, { reply: UNKNOWN_CARD_M36_REPLY }),
  );
  assert.ok(html.includes('data-unknown-card-fallback="true"'));
  assert.ok(html.includes('CreatorGroupBuyLiveCard'));
  assert.ok(html.includes('已拦截 2 个未知卡片动作'));
  // Zero interactive buttons or anchor links rendered for unknown card actions
  assert.equal(html.includes('<button'), false);
  assert.equal(html.includes('<script>'), false);
});

test('ComparisonCard refuses to compute price deltas across mismatched or missing priceBasis', () => {
  const sameBasis = computeSafePriceDelta(
    { priceMinor: 28900, priceBasis: 'page', currency: 'CNY' },
    { priceMinor: 21900, priceBasis: 'page', currency: 'CNY' },
  );
  assert.equal(sameBasis.comparable, true);
  assert.equal(sameBasis.deltaMinor, -7000);
  assert.ok(sameBasis.displayText.includes('¥70'));

  const mismatchedBasis = computeSafePriceDelta(
    { priceMinor: 28900, priceBasis: 'page', currency: 'CNY' },
    { priceMinor: 24900, priceBasis: 'promotion_unverified', currency: 'CNY' },
  );
  assert.equal(mismatchedBasis.comparable, false);
  assert.equal(mismatchedBasis.deltaMinor, null);
  assert.equal(mismatchedBasis.displayText, '价格口径不同，不计算差价');

  // Unknown price never turns into ¥0
  assert.equal(formatMinorPrice(null), '价格未返回');
  assert.equal(formatMinorPrice(0), '¥0');

  const degradedCmpFixture = CARD_FIXTURE_CATALOG.find(
    (f) => f.fixtureId === 'comparison-degraded-price-basis-mismatch',
  );
  const html = renderToStaticMarkup(
    React.createElement(ReplyBlockRenderer, {
      reply: degradedCmpFixture.reply,
    }),
  );
  assert.equal(
    COMPARISON_DEGRADED_BASIS_MISMATCH.leftSubject.priceBasis !==
      COMPARISON_DEGRADED_BASIS_MISMATCH.rightSubject.priceBasis,
    true,
  );
  assert.ok(html.includes('data-price-comparable="false"'));
  assert.ok(html.includes('价格口径不同，不计算差价'));
});

test('TryOnCard enforces iKawn Mirror pre-start consent, busy-lock, M17/M18 guards, M16 photo fallback, and zero Decart/auto-calls', () => {
  assert.equal(TRYON_NORMAL_IKAWN_CONSENT_GATE.provider, 'ikawn_mirror');
  assert.equal(TRYON_NORMAL_IKAWN_CONSENT_GATE.mirrorModel, 'mirror-1');
  assert.equal(TRYON_NORMAL_IKAWN_CONSENT_GATE.sdkChannel, 'mirror.js');
  assert.equal(TRYON_NORMAL_IKAWN_CONSENT_GATE.liveCallsEnabled, false);

  const normalFixture = CARD_FIXTURE_CATALOG.find(
    (f) => f.fixtureId === 'tryon-normal-ikawn-preconfirm',
  );
  const normalHtml = renderToStaticMarkup(
    React.createElement(ReplyBlockRenderer, { reply: normalFixture.reply }),
  );
  assert.ok(normalHtml.includes('iKawn Mirror (mirror-1 · mirror.js)'));
  assert.ok(normalHtml.includes('data-ikawn-live-calls-enabled="false"'));
  assert.ok(normalHtml.includes('data-prestart-gate="true"'));
  assert.ok(normalHtml.includes('data-stale-frame-guard="true"'));

  const deniedFixture = CARD_FIXTURE_CATALOG.find(
    (f) => f.fixtureId === 'tryon-degraded-camera-denied-m16',
  );
  assert.equal(TRYON_DEGRADED_CAMERA_DENIED_M16.busyLock, true);
  const deniedHtml = renderToStaticMarkup(
    React.createElement(ReplyBlockRenderer, { reply: deniedFixture.reply }),
  );
  assert.ok(deniedHtml.includes('data-camera-denied-fallback="true"'));
  assert.ok(deniedHtml.includes('Seedream'));
  assert.ok(deniedHtml.includes('data-old-version-indicator="true"'));
  assert.ok(deniedHtml.includes('data-busy-lock="true"'));

  // Verify InspirationCard M10 degraded fixture renders zero fake <img> cover
  const m10Fixture = CARD_FIXTURE_CATALOG.find(
    (f) => f.fixtureId === 'inspiration-degraded-text-only-m10',
  );
  assert.equal(INSPIRATION_DEGRADED_TEXT_ONLY_M10.analysisBasis, 'text_only');
  const m10Html = renderToStaticMarkup(
    React.createElement(ReplyBlockRenderer, { reply: m10Fixture.reply }),
  );
  assert.equal(m10Html.includes('<img'), false);
  assert.ok(m10Html.includes('仅依据标题与摘要文字（未读图）'));
});

test('SizeCard S08/M21/M22 guards and OutfitProposalABPrototype Variant A/B + S05 visual-order binding', () => {
  // S08: +2/+1/0 cm and sleeve unknown
  assert.deepEqual(
    SIZE_NORMAL_NAVY_S08.measurements.map((m) => m.deltaCm),
    [2, 1, 0, null],
  );
  // M21/M22: chest 56 unknown method never auto-doubled; stale chart blocks recommendation
  assert.equal(SIZE_DEGRADED_AMBIGUOUS_AND_STALE_M21_M22.recommendedSize, null);
  assert.equal(
    SIZE_DEGRADED_AMBIGUOUS_AND_STALE_M21_M22.measurements[0].deltaCm,
    null,
  );

  // S05: "看第二件的尺码" stays bound to frozen display order #2 even if backend re-sorts
  const resolved = resolveCandidateByVisualOrder(
    ['p-oat-289', 'p-navy-219'],
    ['p-navy-219', 'p-oat-289'],
    2,
  );
  assert.equal(resolved.resolvedItemId, 'p-navy-219');
  assert.equal(resolved.ambiguous, false);
  assert.equal(
    resolveCandidateByVisualOrder(['p-oat-289'], ['p-oat-289'], 3).ambiguous,
    true,
  );

  // Variant A vs Variant B prototype SSR verification
  const variantAHtml = renderToStaticMarkup(
    React.createElement(OutfitProposalABPrototype, {
      initialVariant: 'variant_a_dual',
      initialLookVersion: 'lv-2',
    }),
  );
  assert.ok(variantAHtml.includes('data-testid="variant-a-dual-grid"'));
  assert.ok(variantAHtml.includes('已有衣橱 · ¥0'));
  assert.ok(variantAHtml.includes('待购候选 · ¥219'));
  assert.ok(variantAHtml.includes('#1'));
  assert.ok(variantAHtml.includes('#2'));

  const variantBHtml = renderToStaticMarkup(
    React.createElement(OutfitProposalABPrototype, {
      initialVariant: 'variant_b_slot_diff',
      initialLookVersion: 'lv-2',
    }),
  );
  assert.ok(variantBHtml.includes('data-testid="variant-b-slot-diff"'));
  assert.ok(variantBHtml.includes('g-black'));
  assert.ok(variantBHtml.includes('-¥70'));

  // 7-Turn Phase 1 sequence completeness
  assert.equal(PHASE1_SEVEN_TURN_DEMO.length, 7);
  for (const turn of PHASE1_SEVEN_TURN_DEMO) {
    const turnHtml = renderToStaticMarkup(
      React.createElement(ReplyBlockRenderer, { reply: turn.reply }),
    );
    assert.ok(turnHtml.length > 40);
  }
});

test('dynamic-cards source tree has zero dangerouslySetInnerHTML, zero Decart imports, and zero secret tokens', () => {
  const files = collectSourceFiles(HERE).filter(
    (file) => !file.endsWith('dynamic-cards.test.mjs'),
  );
  assert.ok(files.length >= 17);

  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    assert.equal(
      content.includes('dangerouslySetInnerHTML'),
      false,
      `Forbidden dangerouslySetInnerHTML in ${file}`,
    );
    assert.equal(
      /decart/i.test(content),
      false,
      `Forbidden legacy Decart reference in ${file} (must use iKawn Mirror)`,
    );
    assert.equal(
      /(?:JUSTONEAPI_TOKEN|IKAWN_API_KEY|QODER_ACCESS_TOKEN|SESSION_SECRET)\s*=\s*['"][^'"]+['"]/.test(
        content,
      ),
      false,
      `Potential hardcoded secret in ${file}`,
    );
  }
});
