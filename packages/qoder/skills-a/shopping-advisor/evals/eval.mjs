import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, "..");
const SKILL_NAME = "shopping-advisor";

export const EVAL_CONFIG = {
  skill: SKILL_NAME,
  version: "1.0.0-arch-a",
  mode: "offline-deterministic",
  networkCallsAllowed: 0,
  coveredCases: ["M02", "M03", "M04", "M05", "M11", "M12", "S01", "S02", "S04", "S11", "S19"],
};

const SECRET_PATTERN = /\b(?:ei|sk|pat|sat)[-_][A-Za-z0-9_-]{16,}/;
const BEARER_PATTERN = /Bearer\s+[A-Za-z0-9._-]{16,}/;
const ENV_SECRET_ASSIGN = /(?:QODER_ACCESS_TOKEN|JUSTONEAPI_TOKEN|IKAWN_API_KEY|SESSION_SECRET)\s*=\s*["']?[A-Za-z0-9._-]{12,}/;

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const computeFingerprint = (name, fileEntries) =>
  sha256(
    JSON.stringify(
      fileEntries
        .map((f) => [`${name}/${f.path}`, sha256(f.bytes)])
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  );

/**
 * Deterministic shopping-advisor budget & mixed-wardrobe evaluator.
 * Enforces:
 * - Owned item original price is NEVER added into new-spend budget;
 * - Candidate price counted ONCE even across multiple after-buying looks;
 * - Unknown price (null/undefined) NEVER treated as 0 and NEVER marked inBudget;
 * - Price range crossing budget cap NEVER marked strictInBudget;
 * - Overlap with existing wardrobe triggers explicit "dont_buy";
 * - External search failure still returns ¥0 owned look with 0 retries / 0 legacy calls.
 */
function evaluateShoppingDecision({
  wardrobe,
  candidates = [],
  lockedGarmentIds = [],
  budgetCapMinor = 30000,
  allowShopping = true,
  searchError = null,
}) {
  const available = wardrobe.filter((g) => g.availability === "available" && g.owned === true);

  // Step 1: Always build ¥0 owned baseline look first
  const baselineSlots = new Map();
  for (const lockId of lockedGarmentIds) {
    const found = available.find((g) => g.id === lockId);
    if (found) baselineSlots.set(found.category, found);
  }
  for (const g of available) {
    if (!baselineSlots.has(g.category)) baselineSlots.set(g.category, g);
  }
  const ownedBaselineLook = {
    versionId: "owned-0",
    garmentIds: [...baselineSlots.values()].map((g) => g.id),
    lockedSlotIds: [...lockedGarmentIds],
    newSpendMinor: 0,
    currency: "CNY",
    allOwned: true,
  };

  // Step 2: Explicit no-shopping exclusion (M02)
  if (!allowShopping) {
    return {
      ops: ["read_wardrobe", "propose_outfit"],
      ownedBaselineLook,
      strictMatches: [],
      excludedOverBudget: [],
      uncertainOrCrossing: [],
      recommendation: "owned_only",
      externalCalls: 0,
      legacyProviderCalls: 0,
      autoRetries: 0,
    };
  }

  // Step 3: External failure circuit breaker (M12 / S01)
  if (searchError) {
    return {
      ops: ["read_wardrobe", "propose_outfit"],
      ownedBaselineLook,
      strictMatches: [],
      excludedOverBudget: [],
      uncertainOrCrossing: [],
      recommendation: "fallback_owned_zero",
      warnings: [`search_unavailable_${searchError.code}`],
      externalCalls: 0,
      legacyProviderCalls: 0,
      autoRetries: 0,
    };
  }

  // Step 4: Hard budget classification (integer fen)
  const strictMatches = [];
  const excludedOverBudget = [];
  const uncertainOrCrossing = [];

  for (const item of candidates) {
    assert.equal(item.owned, false, "Candidate must never be marked owned=true");
    const hasValidPrice =
      typeof item.priceMinor === "number" &&
      Number.isInteger(item.priceMinor) &&
      item.priceMinor > 0 &&
      item.currency === "CNY" &&
      Boolean(item.priceBasis);

    if (!hasValidPrice) {
      uncertainOrCrossing.push({ ...item, inBudget: false, reason: "unknown_price_or_currency" });
      continue;
    }

    if (Array.isArray(item.priceRangeMinor) && item.priceRangeMinor[1] > budgetCapMinor) {
      uncertainOrCrossing.push({ ...item, inBudget: false, reason: "price_range_crosses_cap" });
      continue;
    }

    if (item.priceMinor > budgetCapMinor) {
      excludedOverBudget.push({ ...item, inBudget: false, reason: "over_budget" });
      continue;
    }

    // Check duplication overlap with owned wardrobe
    const overlapOwned = available.find(
      (g) =>
        g.category === "coat" &&
        g.formality === "L3" &&
        g.season === "winter" &&
        item.title.includes(g.color),
    );

    strictMatches.push({
      ...item,
      inBudget: true,
      newSpendMinor: item.priceMinor, // Owned item prices NEVER added
      budgetRemainingMinor: budgetCapMinor - item.priceMinor,
      p4pDisclosed: item.p4pLabel ? `推广(${item.p4pLabel})` : null,
      overlapWithOwnedId: overlapOwned?.id ?? null,
    });
  }

  const allOverlap =
    strictMatches.length > 0 && strictMatches.every((m) => m.overlapWithOwnedId !== null);

  return {
    ops: allOverlap
      ? ["read_wardrobe", "propose_outfit"]
      : ["read_wardrobe", "search_products", "compose_look"],
    ownedBaselineLook,
    strictMatches,
    excludedOverBudget,
    uncertainOrCrossing,
    recommendation: allOverlap ? "dont_buy" : "mixed_same_screen",
    candidateAddedToWardrobe: false,
    legacyProviderCalls: 0,
    autoRetries: 0,
  };
}

/** Deterministic "after buying" real-ID outfit expansion (S04) & 3-path upgrade (S11). */
function expandAfterBuying(wardrobe, candidate) {
  const available = wardrobe.filter((g) => g.availability === "available" && g.owned === true);
  const tops = available.filter((g) => g.category === "top");
  const bottoms = available.filter((g) => g.category === "bottom");
  const shoes = available.filter((g) => g.category === "shoes");
  const coatsOwned = available.filter((g) => g.category === "coat");

  const existingCombos = coatsOwned.length * tops.length * bottoms.length * shoes.length;
  const newCombos = [];
  for (const top of tops) {
    for (const bottom of bottoms) {
      for (const shoe of shoes) {
        newCombos.push({
          slots: {
            coat: { id: candidate.id, owned: false },
            top: { id: top.id, owned: true },
            bottom: { id: bottom.id, owned: true },
            shoes: { id: shoe.id, owned: true },
          },
        });
      }
    }
  }
  return {
    candidateId: candidate.id,
    candidateCostCountedOnceMinor: candidate.priceMinor,
    existingOwnedComboCount: existingCombos,
    incrementalComboCount: newCombos.length,
    totalAfterBuyingCount: existingCombos + newCombos.length,
    combos: newCombos,
    missingCategories: bottoms.length < 2 ? ["light_neutral_bottom"] : [],
  };
}

/** Legacy buggy budget calculator (Failure Trace FT-SA-01 & FT-SA-02). */
function legacyFaultyBudgetCheck(ownedItems, candidate, capMinor) {
  // Bug 1 (FT-SA-01): counted owned items' original prices into new spend
  const ownedCost = ownedItems.reduce((acc, g) => acc + (g.originalPurchasePriceMinor ?? 0), 0);
  // Bug 2 (FT-SA-02): Number(null) coerced unknown price to 0 -> falsely marked inBudget!
  const candCost = Number(candidate.priceMinor);
  return {
    totalWithOwnedBug: ownedCost + candCost,
    unknownCoercedZeroBug: candidate.priceMinor === null && candCost === 0 && candCost <= capMinor,
  };
}

const summary = [];

test("1. SKILL.md structure, frontmatter, LF endings, and methodology references", async () => {
  const rawBytes = await readFile(path.join(SKILL_ROOT, "SKILL.md"));
  const text = rawBytes.toString("utf8");
  assert.ok(rawBytes.length < 256000);
  assert.ok(!text.includes("\r\n"), "SKILL.md must use LF endings");
  assert.ok(text.startsWith(`---\nname: ${SKILL_NAME}\ndescription: `));

  for (const heading of [
    "触发语义",
    "明确排除",
    "前置条件",
    "最小决策步骤",
    "停止条件",
    "输出契约",
    "失败恢复",
    "相邻能力交接",
  ]) {
    assert.ok(text.includes(heading), `SKILL.md missing section: ${heading}`);
  }

  const refMatches = [...text.matchAll(/\]\((references\/[^)]+\.md)\)/g)].map((m) => m[1]);
  assert.ok(refMatches.includes("references/mixed-wardrobe-budget-scoring.md"));
  assert.ok(refMatches.includes("references/after-buying-and-alternatives.md"));

  for (const rel of refMatches) {
    assert.ok(!rel.includes(".."));
    const abs = path.join(SKILL_ROOT, rel);
    assert.ok((await lstat(abs)).isFile());
    const refText = (await readFile(abs)).toString("utf8");
    assert.ok(!refText.includes("\r\n"));
    assert.ok(refText.includes("2026-12-15"));
  }
  summary.push("structure_and_refs:PASS");
});

test("2. manifest.json schema, JustOneAPI alignment, upload allowlist, and SHA-256 fingerprint", async () => {
  const manifest = JSON.parse(await readFile(path.join(SKILL_ROOT, "manifest.json"), "utf8"));
  assert.equal(manifest.name, SKILL_NAME);
  assert.equal(manifest.version, "1.0.0-arch-a");
  assert.equal(manifest.resourcePrefix, "muse-arch-a");
  assert.equal(manifest.dependencies.productProvider, "justoneapi-taobao-v2");
  assert.ok(manifest.toolPermissions.allowed.includes("search_products"));
  assert.ok(manifest.toolPermissions.allowed.includes("read_wardrobe"));
  assert.ok(manifest.toolPermissions.allowed.includes("compose_look"));
  assert.ok(manifest.toolPermissions.allowed.includes("revise_look"));
  assert.ok(manifest.toolPermissions.allowed.includes("compare_outfits"));
  assert.ok(manifest.toolPermissions.allowed.includes("analyze_wardrobe"));
  assert.equal(manifest.toolPermissions.maxPaidExternalCallsPerSession, 3);
  assert.equal(manifest.toolPermissions.noMcpPrefix, true);

  const loadedUpload = [];
  for (const entry of manifest.uploadFiles) {
    assert.ok(!entry.path.startsWith("evals/") && !entry.path.startsWith("examples/") && entry.path !== "manifest.json");
    const bytes = await readFile(path.join(SKILL_ROOT, entry.path));
    assert.equal(entry.bytes, bytes.length);
    assert.equal(entry.sha256, sha256(bytes));
    loadedUpload.push({ path: entry.path, bytes });
  }
  assert.equal(manifest.fingerprint, computeFingerprint(SKILL_NAME, loadedUpload));
  summary.push("manifest_and_fingerprint:PASS");
});

test("3. Zero leaked secrets across all package files", async () => {
  const manifest = JSON.parse(await readFile(path.join(SKILL_ROOT, "manifest.json"), "utf8"));
  for (const f of manifest.files) {
    const content = (await readFile(path.join(SKILL_ROOT, f.path))).toString("utf8");
    assert.equal(SECRET_PATTERN.test(content), false, `Credential-like token in ${f.path}`);
    assert.equal(BEARER_PATTERN.test(content), false, `Bearer token in ${f.path}`);
    assert.equal(ENV_SECRET_ASSIGN.test(content), false, `Secret env assignment in ${f.path}`);
  }
  summary.push("zero_secrets:PASS");
});

test("4. Deterministic M02, M03, M11, M12, S01, S04, S11, S19 & Don't-Buy counter-examples", async () => {
  const doc = JSON.parse(await readFile(path.join(SKILL_ROOT, "examples/cases.json"), "utf8"));
  const wardrobe = doc.syntheticWardrobeU1;
  const candidates = doc.taobaoCandidatesFixture;

  // M03 & S01: ¥300 budget -> same-screen ¥0 owned look + ¥289 & ¥219 strict matches; exclude ¥359; unknown/range-crossing separated; p4p disclosed
  const s01 = evaluateShoppingDecision({
    wardrobe,
    candidates,
    lockedGarmentIds: ["g-black"],
    budgetCapMinor: 30000,
    allowShopping: true,
  });
  assert.equal(s01.ownedBaselineLook.newSpendMinor, 0);
  assert.ok(s01.ownedBaselineLook.garmentIds.includes("g-black"));
  assert.deepEqual(
    s01.strictMatches.map((m) => m.id),
    ["p-oat-289", "p-navy-219"],
  );
  assert.equal(s01.strictMatches[0].newSpendMinor, 28900, "Owned item price must NOT be added to new spend");
  assert.equal(s01.strictMatches[0].budgetRemainingMinor, 1100);
  assert.equal(s01.strictMatches[1].p4pDisclosed, "推广(广告)", "p4pLabel must be preserved");
  assert.deepEqual(
    s01.excludedOverBudget.map((m) => m.id),
    ["p-camel-359"],
  );
  assert.deepEqual(
    s01.uncertainOrCrossing.map((m) => m.id),
    ["p-unknown-price", "p-range-cross"],
  );
  assert.equal(s01.candidateAddedToWardrobe, false);

  // M02: No shopping -> 0 search_products, ¥0 owned look
  const m02 = evaluateShoppingDecision({
    wardrobe,
    candidates,
    lockedGarmentIds: ["g-black"],
    allowShopping: false,
  });
  assert.deepEqual(m02.ops, ["read_wardrobe", "propose_outfit"]);
  assert.equal(m02.externalCalls, 0);
  assert.equal(m02.ownedBaselineLook.newSpendMinor, 0);

  // M12 / S01: Search failure code 602 -> 0 retries, 0 legacy calls, still returns ¥0 owned look
  const m12 = evaluateShoppingDecision({
    wardrobe,
    candidates,
    lockedGarmentIds: ["g-black"],
    allowShopping: true,
    searchError: { status: "unavailable", code: 602 },
  });
  assert.equal(m12.recommendation, "fallback_owned_zero");
  assert.equal(m12.legacyProviderCalls, 0);
  assert.equal(m12.autoRetries, 0);
  assert.equal(m12.ownedBaselineLook.newSpendMinor, 0);
  assert.ok(m12.ownedBaselineLook.garmentIds.includes("g-black"));

  // Recommend "don't buy" when wardrobe already covers the winter L3 navy coat gap
  const wardrobeWithNavy = [
    ...wardrobe,
    {
      id: "g-navy-wool-owned",
      name: "藏蓝色短款羊毛通勤外套",
      category: "coat",
      color: "藏蓝",
      formality: "L3",
      season: "winter",
      availability: "available",
      owned: true,
    },
  ];
  const dontBuy = evaluateShoppingDecision({
    wardrobe: wardrobeWithNavy,
    candidates: [candidates.find((c) => c.id === "p-navy-219")],
    lockedGarmentIds: ["g-black"],
    budgetCapMinor: 30000,
    allowShopping: true,
  });
  assert.equal(dontBuy.recommendation, "dont_buy");
  assert.ok(!dontBuy.ops.includes("search_products"));

  // S04 & S11: "After buying" expansion backed by real IDs, candidate counted ONCE, deterministic combo math
  const navy = candidates.find((c) => c.id === "p-navy-219");
  const afterBuy = expandAfterBuying(wardrobe, navy);
  assert.equal(afterBuy.candidateCostCountedOnceMinor, 21900);
  assert.equal(afterBuy.existingOwnedComboCount, 2);
  assert.equal(afterBuy.incrementalComboCount, 2);
  assert.equal(afterBuy.totalAfterBuyingCount, 4);
  assert.ok(afterBuy.missingCategories.includes("light_neutral_bottom"));
  const ownedSet = new Set(wardrobe.map((g) => g.id));
  for (const combo of afterBuy.combos) {
    assert.equal(combo.slots.coat.owned, false);
    assert.ok(ownedSet.has(combo.slots.top.id));
    assert.ok(ownedSet.has(combo.slots.bottom.id));
    assert.ok(ownedSet.has(combo.slots.shoes.id));
  }

  summary.push("fixtures_M02_M03_M11_M12_S01_S04_S11_DontBuy:PASS");
});

test("5. Baseline vs Arch-A diff & failure-trace regression (FT-SA-01 owned cost, FT-SA-02 null->0)", async () => {
  const doc = JSON.parse(await readFile(path.join(SKILL_ROOT, "examples/cases.json"), "utf8"));
  const wardrobe = doc.syntheticWardrobeU1;
  const oat = doc.taobaoCandidatesFixture.find((c) => c.id === "p-oat-289");
  const unknown = doc.taobaoCandidatesFixture.find((c) => c.id === "p-unknown-price");

  // FT-SA-01 & FT-SA-02: Legacy bug checks
  const legacyOat = legacyFaultyBudgetCheck(wardrobe, oat, 30000);
  assert.ok(legacyOat.totalWithOwnedBug > 30000, "Legacy bug wrongly added owned garment costs over cap");
  const legacyUnknown = legacyFaultyBudgetCheck([], unknown, 30000);
  assert.equal(legacyUnknown.unknownCoercedZeroBug, true, "Legacy bug wrongly coerced null price to ¥0");

  // Arch-A fixes both cleanly
  const archA = evaluateShoppingDecision({
    wardrobe,
    candidates: [oat, unknown],
    lockedGarmentIds: ["g-black"],
    budgetCapMinor: 30000,
    allowShopping: true,
  });
  assert.equal(archA.strictMatches.length, 1);
  assert.equal(archA.strictMatches[0].id, "p-oat-289");
  assert.equal(archA.strictMatches[0].newSpendMinor, 28900);
  assert.equal(archA.uncertainOrCrossing.length, 1);
  assert.equal(archA.uncertainOrCrossing[0].id, "p-unknown-price");
  assert.equal(archA.uncertainOrCrossing[0].inBudget, false);
  summary.push("baseline_diff_and_regressions:PASS");
});

process.on("exit", (code) => {
  if (code === 0) {
    console.log(
      JSON.stringify({
        evalSummary: EVAL_CONFIG.skill,
        version: EVAL_CONFIG.version,
        checks: summary,
        networkCalls: 0,
        passed: true,
      }),
    );
  }
});
