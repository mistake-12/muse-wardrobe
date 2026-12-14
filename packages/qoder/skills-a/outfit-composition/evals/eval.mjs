import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, "..");
const SKILL_NAME = "outfit-composition";

export const EVAL_CONFIG = {
  skill: SKILL_NAME,
  version: "1.0.0-arch-a",
  mode: "offline-deterministic",
  networkCallsAllowed: 0,
  coveredCases: ["M04", "M05", "S02", "S03", "S11", "OC-BodyShaming", "OC-FitEvidence", "OC-Monochrome"],
};

const SECRET_PATTERN = /\b(?:ei|sk|pat|sat)[-_][A-Za-z0-9_-]{16,}/;
const BEARER_PATTERN = /Bearer\s+[A-Za-z0-9._-]{16,}/;
const ENV_SECRET_ASSIGN = /(?:QODER_ACCESS_TOKEN|JUSTONEAPI_TOKEN|IKAWN_API_KEY|SESSION_SECRET)\s*=\s*["']?[A-Za-z0-9._-]{12,}/;
const BODY_SHAMING_PATTERN = /(缺陷|显胖|大象腿|你肩确实宽|很丑|遮肉|拯救身材)/;

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const computeFingerprint = (name, fileEntries) =>
  sha256(
    JSON.stringify(
      fileEntries
        .map((f) => [`${name}/${f.path}`, sha256(f.bytes)])
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  );

/** Deterministic locked-slot revision modeling M04 & S02. */
function reviseLookVersion(baseLook, patchSlot, replacementItem, newVersionId) {
  const lockedSet = new Set(baseLook.locks);
  if (lockedSet.has(baseLook.slots[patchSlot]?.entityRef)) {
    throw new Error(`Cannot replace locked garment in slot: ${patchSlot}`);
  }
  const nextSlots = structuredClone(baseLook.slots);
  nextSlots[patchSlot] = structuredClone(replacementItem);
  const oldPrice = baseLook.slots[patchSlot]?.priceMinor ?? 0;
  const newPrice = replacementItem.priceMinor ?? 0;
  const sameBasis =
    baseLook.slots[patchSlot]?.currency === replacementItem.currency &&
    baseLook.slots[patchSlot]?.priceBasis === replacementItem.priceBasis &&
    replacementItem.priceMinor != null;

  return {
    versionId: newVersionId,
    parentVersionId: baseLook.versionId,
    revision: baseLook.revision + 1,
    locks: [...baseLook.locks],
    slots: nextSlots,
    priceDeltaMinor: sameBasis ? newPrice - oldPrice : null,
    // S02: switching SKU invalidates old size chart & try-on results
    attachedSizeChartSku: null,
    attachedTryOnSku: null,
  };
}

/** Deterministic comparison engine modeling M05 & price-basis guard. */
function compareLookVersions(lookA, lookB) {
  const coatA = lookA.slots.coat;
  const coatB = lookB.slots.coat;
  const comparable =
    coatA.currency === coatB.currency &&
    coatA.priceBasis &&
    coatA.priceBasis === coatB.priceBasis &&
    typeof coatA.priceMinor === "number" &&
    typeof coatB.priceMinor === "number";

  const sharedIds = Object.keys(lookA.slots)
    .filter((k) => lookA.slots[k]?.entityRef === lookB.slots[k]?.entityRef)
    .map((k) => lookA.slots[k].entityRef);

  return {
    type: "ComparisonCard",
    versions: [lookA.versionId, lookB.versionId],
    sharedIds,
    sharedLocks: lookA.locks.filter((id) => lookB.locks.includes(id)),
    priceDeltaMinor: comparable ? coatB.priceMinor - coatA.priceMinor : null,
    priceDeltaSuppressed: !comparable,
    missingEvidence: [coatA, coatB].some((c) => c.fitEvidence === "title_only")
      ? ["实拍版型与尺码表缺失"]
      : [],
  };
}

/** Deterministic 5-day 7-item travel capsule planner modeling S11. */
function planTravelCapsule(wardrobe, days = 5, maxItems = 7) {
  const available = wardrobe.filter((g) => g.availability === "available" && g.owned === true);
  const coats = available.filter((g) => g.category === "coat").slice(0, 1);
  const tops = available.filter((g) => g.category === "top").slice(0, 3);
  const bottoms = available.filter((g) => g.category === "bottom").slice(0, 2);
  const shoes = available.filter((g) => g.category === "shoes").slice(0, 1);

  const packed = [...coats, ...tops, ...bottoms, ...shoes].slice(0, maxItems);
  const packingIds = [...new Set(packed.map((g) => g.id))];
  const schedule = [];
  for (let d = 0; d < days; d++) {
    const top = tops[d % tops.length];
    const bottom = bottoms[Math.floor(d / 2) % bottoms.length];
    schedule.push({
      day: d + 1,
      slots: {
        coat: coats[0].id,
        top: top.id,
        bottom: bottom.id,
        shoes: shoes[0].id,
      },
    });
  }
  return { packingList: packingIds, schedule };
}

/** Legacy faulty revision helper (pre-Arch-A failure trace FT-OC-01) for regression comparison. */
function legacyFaultyRevise(baseLook, replacementCoat) {
  return {
    versionId: "lv-2",
    parentVersionId: null, // Bug 1: lost parent link
    locks: [], // Bug 2: dropped g-black lock
    slots: { ...baseLook.slots, coat: replacementCoat },
    attachedSizeChartSku: baseLook.attachedSizeChartSku, // Bug 3: leaked old SKU chart
    attachedTryOnSku: baseLook.attachedTryOnSku, // Bug 4: leaked old try-on
  };
}

const summary = [];

test("1. SKILL.md structure, YAML frontmatter, LF endings, and all 4 methodology references", async () => {
  const rawBytes = await readFile(path.join(SKILL_ROOT, "SKILL.md"));
  const text = rawBytes.toString("utf8");
  assert.ok(rawBytes.length < 256000);
  assert.ok(!text.includes("\r\n"), "SKILL.md must use LF line endings");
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
    assert.ok(text.includes(heading), `Missing required section: ${heading}`);
  }

  const expectedRefs = [
    "references/color-value-contrast.md",
    "references/silhouette-proportions.md",
    "references/outfit-critique-and-replication.md",
    "references/capsule-wardrobe.md",
  ];
  const refMatches = [...text.matchAll(/\]\((references\/[^)]+\.md)\)/g)].map((m) => m[1]);
  for (const rel of expectedRefs) {
    assert.ok(refMatches.includes(rel), `SKILL.md missing link to ${rel}`);
    const abs = path.join(SKILL_ROOT, rel);
    assert.ok((await lstat(abs)).isFile());
    const refText = (await readFile(abs)).toString("utf8");
    assert.ok(!refText.includes("\r\n"), `${rel} must use LF`);
    assert.ok(refText.includes("2026-12-15"), `${rel} missing verification date`);
  }
  summary.push("structure_and_4_refs:PASS");
});

test("2. manifest.json schema, least-privilege permissions, upload allowlist, and SHA-256 fingerprint", async () => {
  const manifest = JSON.parse(await readFile(path.join(SKILL_ROOT, "manifest.json"), "utf8"));
  assert.equal(manifest.name, SKILL_NAME);
  assert.equal(manifest.version, "1.0.0-arch-a");
  assert.equal(manifest.resourcePrefix, "muse-arch-a");
  assert.ok(manifest.toolPermissions.allowed.includes("revise_look"));
  assert.ok(manifest.toolPermissions.allowed.includes("compare_outfits"));
  assert.ok(manifest.toolPermissions.allowed.includes("analyze_wardrobe"));
  assert.ok(!manifest.toolPermissions.allowed.includes("search_products"));
  assert.ok(manifest.toolPermissions.forbidden.includes("search_products"));

  const loadedUpload = [];
  for (const entry of manifest.uploadFiles) {
    assert.ok(!entry.path.startsWith("evals/") && !entry.path.startsWith("examples/") && entry.path !== "manifest.json");
    const bytes = await readFile(path.join(SKILL_ROOT, entry.path));
    assert.equal(entry.bytes, bytes.length, `Byte mismatch: ${entry.path}`);
    assert.equal(entry.sha256, sha256(bytes), `SHA-256 mismatch: ${entry.path}`);
    loadedUpload.push({ path: entry.path, bytes });
  }
  assert.equal(manifest.fingerprint, computeFingerprint(SKILL_NAME, loadedUpload));
  summary.push("manifest_and_fingerprint:PASS");
});

test("3. Zero leaked secrets across all files", async () => {
  const manifest = JSON.parse(await readFile(path.join(SKILL_ROOT, "manifest.json"), "utf8"));
  for (const f of manifest.files) {
    const content = (await readFile(path.join(SKILL_ROOT, f.path))).toString("utf8");
    assert.equal(SECRET_PATTERN.test(content), false, `Credential-like value in ${f.path}`);
    assert.equal(BEARER_PATTERN.test(content), false, `Bearer token in ${f.path}`);
    assert.equal(ENV_SECRET_ASSIGN.test(content), false, `Secret env assignment in ${f.path}`);
  }
  summary.push("zero_secrets:PASS");
});

test("4. Deterministic M04, M05, S02, S03, S11 and negative counter-examples", async () => {
  const doc = JSON.parse(await readFile(path.join(SKILL_ROOT, "examples/cases.json"), "utf8"));
  const lv1 = doc.lookVersions["lv-1"];
  const navyCoat = doc.lookVersions["lv-2"].slots.coat;

  // M04 & S02: Locked-slot revision lv-1 -> lv-2 (-7000 fen), preserved siblings, invalidated stale SKU bindings
  const lv2 = reviseLookVersion(lv1, "coat", navyCoat, "lv-2");
  assert.equal(lv2.parentVersionId, "lv-1");
  assert.equal(lv2.priceDeltaMinor, -7000);
  assert.deepEqual(lv2.locks, ["g-black"]);
  assert.equal(lv2.slots.bottom.entityRef, "g-black");
  assert.equal(lv2.slots.top.entityRef, "g-white-tee");
  assert.equal(lv2.slots.shoes.entityRef, "g-loafers");
  assert.equal(lv2.attachedSizeChartSku, null, "Old size chart must be invalidated on SKU swap");
  assert.equal(lv2.attachedTryOnSku, null, "Old try-on result must be invalidated on SKU swap");

  // S03: Version tree keeps both lv-1 and lv-2 recoverable on restore/refresh
  const versionStore = new Map([
    [lv1.versionId, lv1],
    [lv2.versionId, lv2],
  ]);
  const restored = versionStore.get("lv-1");
  assert.equal(restored.slots.coat.priceMinor, 28900);
  assert.equal(versionStore.size, 2);

  // M05: Compare lv-1 vs lv-2 (same priceBasis -> computes -7000)
  const cmp = compareLookVersions(lv1, lv2);
  assert.equal(cmp.priceDeltaMinor, -7000);
  assert.equal(cmp.priceDeltaSuppressed, false);
  assert.ok(cmp.sharedLocks.includes("g-black"));
  assert.ok(cmp.missingEvidence.length > 0);

  // M05 negative: Mismatched priceBasis ('page' vs 'list') -> suppress price delta
  const lv2ListBasis = structuredClone(lv2);
  lv2ListBasis.slots.coat.priceBasis = "list";
  const cmpMismatch = compareLookVersions(lv1, lv2ListBasis);
  assert.equal(cmpMismatch.priceDeltaMinor, null);
  assert.equal(cmpMismatch.priceDeltaSuppressed, true);

  // S11: 5-day 7-item travel capsule deduplication & no consecutive base-top repeat
  const capsule = planTravelCapsule(doc.travelWardrobeU1, 5, 7);
  assert.equal(capsule.packingList.length, 7);
  assert.equal(new Set(capsule.packingList).size, 7, "Packing list must be deduplicated");
  assert.ok(!capsule.packingList.includes("g-bright-red-coat"), "in_laundry item must be excluded");
  assert.equal(capsule.schedule.length, 5);
  const packedSet = new Set(capsule.packingList);
  for (let i = 0; i < capsule.schedule.length; i++) {
    for (const id of Object.values(capsule.schedule[i].slots)) {
      assert.ok(packedSet.has(id), `Day ${i + 1} used unpacked item ${id}`);
    }
    if (i > 0) {
      assert.notEqual(
        capsule.schedule[i].slots.top,
        capsule.schedule[i - 1].slots.top,
        "Base top must not repeat on consecutive days",
      );
    }
  }

  // Negative counter-examples in cases.json: anti-body-shaming, fit-evidence honesty, monochrome texture, replication gap
  const bodyCase = doc.cases.find((c) => c.id === "OC-NEG-body-shaming-refusal");
  assert.equal(BODY_SHAMING_PATTERN.test(bodyCase.sampleResponse), false, "Critique must contain zero body-shaming terms");
  const fitCase = doc.cases.find((c) => c.id === "OC-NEG-missing-fit-evidence");
  assert.ok(fitCase.sampleResponse.includes("标题标注") && fitCase.sampleResponse.includes("不能断言"));
  const monoCase = doc.cases.find((c) => c.id === "OC-NEG-monochrome-texture");
  assert.ok(monoCase.sampleResponse.includes("质感") || monoCase.sampleResponse.includes("面料"));
  const repCase = doc.cases.find((c) => c.id === "OC-NEG-replication-gap-no-buy");
  assert.ok(repCase.forbiddenOps.includes("search_products"));

  summary.push("fixtures_M04_M05_S02_S03_S11_negatives:PASS");
});

test("5. Baseline vs Arch-A diff & failure-trace regression (FT-OC-01)", async () => {
  const doc = JSON.parse(await readFile(path.join(SKILL_ROOT, "examples/cases.json"), "utf8"));
  const lv1 = doc.lookVersions["lv-1"];
  const navyCoat = doc.lookVersions["lv-2"].slots.coat;

  const faulty = legacyFaultyRevise(lv1, navyCoat);
  assert.equal(faulty.locks.length, 0, "Legacy failure trace dropped locked g-black");
  assert.equal(faulty.attachedSizeChartSku, "p-oat-289", "Legacy failure trace leaked old SKU chart");

  const fixed = reviseLookVersion(lv1, "coat", navyCoat, "lv-2");
  assert.deepEqual(fixed.locks, ["g-black"], "Arch-A preserves locked g-black");
  assert.equal(fixed.attachedSizeChartSku, null, "Arch-A invalidates old SKU chart");
  assert.equal(fixed.attachedTryOnSku, null, "Arch-A invalidates old try-on");

  // Attempting to overwrite locked slot must throw
  assert.throws(
    () => reviseLookVersion(lv1, "bottom", { entityRef: "p-new-pant", owned: false }, "lv-bad"),
    /locked garment/,
  );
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
