import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const skillDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKILL_NAME = "trend-research";
const SECRET_PATTERNS = [
  /\b(?:ei|sk|pat|sat)[-_][A-Za-z0-9_-]{16,}/,
  /\bBearer\s+[A-Za-z0-9._-]{20,}/,
  /[?&]token=[A-Za-z0-9_-]{12,}/i,
  /(?:JUSTONEAPI_TOKEN|QODER_ACCESS_TOKEN|IKAWN_API_KEY|SESSION_SECRET)\s*[:=]\s*["']?[A-Za-z0-9._-]{16,}/,
];

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const computeFingerprint = (files) =>
  sha256(
    JSON.stringify(
      files.map((f) => [f.path, sha256(f.bytes)]).sort(([a], [b]) => a.localeCompare(b)),
    ),
  );

// Deterministic offline trend deduplication & sampling-bias evaluator (M14 / S12)
function analyzeTrendSample({ notes, hotSeeds = [], priceSamples = [] }) {
  const seenNoteIds = new Set();
  const dedupNotes = [];
  for (const n of notes) {
    const id = String(n.noteId);
    if (seenNoteIds.has(id)) continue;
    seenNoteIds.add(id);
    dedupNotes.push(n);
  }
  const byAuthor = new Map();
  for (const n of dedupNotes) {
    const list = byAuthor.get(n.authorRef) ?? [];
    list.push(n);
    byAuthor.set(n.authorRef, list);
  }
  const uniqueAuthorCount = byAuthor.size;
  const maxNotesBySingleAuthor = Math.max(0, ...[...byAuthor.values()].map((arr) => arr.length));
  const topAuthorShare = dedupNotes.length ? maxNotesBySingleAuthor / dedupNotes.length : 0;
  const sponsoredCount = dedupNotes.filter((n) => n.sponsored === true).length;

  const fashionSeeds = hotSeeds.filter((s) => s.fashionRelevant === true);
  const validPrices = priceSamples
    .filter((p) => p.currency === "CNY" && typeof p.priceMinor === "number" && p.priceBasis)
    .map((p) => p.priceMinor);
  const unknownPriceCount = priceSamples.length - validPrices.length;

  let classification = "small_sample_observation";
  if (uniqueAuthorCount >= 15 && topAuthorShare <= 0.2) classification = "scoped_trend";
  else if (uniqueAuthorCount >= 5) classification = "preliminary_local_sample";

  return {
    rawCount: notes.length,
    dedupNotesCount: dedupNotes.length,
    uniqueAuthorCount,
    topAuthorShare,
    highAuthorConcentration: topAuthorShare > 0.25,
    sponsoredCount,
    classification,
    canClaimPlatformWideTrend: false,
    hotSeedsProveSales: false,
    filteredFashionSeedsCount: fashionSeeds.length,
    priceBand: validPrices.length
      ? { minMinor: Math.min(...validPrices), maxMinor: Math.max(...validPrices), unknownPriceCount }
      : { minMinor: null, maxMinor: null, unknownPriceCount },
  };
}

const results = [];
async function check(name, fn) {
  await fn();
  results.push({ name, status: "pass" });
}

await check("SKILL.md frontmatter, LF endings, size limit, and sections", async () => {
  const raw = await readFile(path.join(skillDir, "SKILL.md"));
  const text = raw.toString("utf8");
  assert.ok(!text.includes("\r\n"), "SKILL.md must use LF line endings");
  assert.ok(text.startsWith(`---\nname: ${SKILL_NAME}\n`), "Frontmatter name must match directory");
  assert.ok(raw.length < 256000);
  for (const heading of ["触发语义", "明确排除", "前置条件", "最小决策步骤", "停止条件", "输出契约", "失败恢复", "相邻能力交接"]) {
    assert.ok(text.includes(heading), `Missing section: ${heading}`);
  }
  const refs = [...text.matchAll(/\(references\/([a-z0-9-]+\.md)\)/g)].map((m) => m[1]);
  assert.ok(refs.length >= 2, "Expected at least 2 linked references");
  for (const ref of refs) {
    assert.ok(!ref.includes(".."));
    const refRaw = await readFile(path.join(skillDir, "references", ref));
    assert.ok(!refRaw.toString("utf8").includes("\r\n"), `references/${ref} must use LF`);
  }
});

await check("manifest.json namespace, permissions, fingerprint, and rollback", async () => {
  const manifest = JSON.parse(await readFile(path.join(skillDir, "manifest.json"), "utf8"));
  assert.equal(manifest.namespace, "muse-arch-a");
  assert.equal(manifest.skillName, SKILL_NAME);
  assert.equal(manifest.resourceName, `muse-arch-a-${SKILL_NAME}`);
  assert.equal(manifest.runtimeGuards.provider, "justoneapi");
  assert.equal(manifest.runtimeGuards.legacyEveryInfraAutoFallback, false);
  assert.equal(manifest.rollback.agentPatchPreservesNonMuseResources, true);
  assert.ok(manifest.toolPermissions.allowed.includes("get_trends"));
  for (const tool of manifest.toolPermissions.allowed) {
    assert.ok(!tool.includes("mcp__") && !tool.includes("functions."));
  }
  const loaded = [];
  for (const entry of manifest.uploadFiles) {
    const bytes = await readFile(path.join(skillDir, entry.path));
    assert.equal(sha256(bytes), entry.sha256, `Hash mismatch for ${entry.path}`);
    loaded.push({ path: `${SKILL_NAME}/${entry.path}`, bytes });
  }
  assert.equal(computeFingerprint(loaded), manifest.fingerprint);
});

await check("zero secret leakage across all skill files", async () => {
  const manifest = JSON.parse(await readFile(path.join(skillDir, "manifest.json"), "utf8"));
  for (const rel of [...manifest.uploadFiles.map((f) => f.path), ...manifest.nonUploadFiles]) {
    const abs = path.join(skillDir, rel);
    assert.ok((await stat(abs)).isFile());
    const content = await readFile(abs, "utf8");
    for (const pat of SECRET_PATTERNS) {
      assert.ok(!pat.test(content), `Credential match in ${rel}`);
    }
  }
});

await check("examples/cases.json completeness and M14/S12 coverage", async () => {
  const bundle = JSON.parse(await readFile(path.join(skillDir, "examples", "cases.json"), "utf8"));
  const categories = new Set(bundle.cases.map((c) => c.category));
  for (const req of ["positive", "multi_turn", "negative", "missing_evidence", "tool_failure"]) {
    assert.ok(categories.has(req), `Missing category: ${req}`);
  }
  const linked = new Set(bundle.cases.flatMap((c) => c.linkedCases));
  for (const id of ["M14", "M12", "M13", "S12"]) {
    assert.ok(linked.has(id), `Missing linked case: ${id}`);
  }
  for (const c of bundle.cases) {
    assert.ok(c.exemplarResponse.length > 20, `${c.id} missing exemplarResponse`);
    assert.ok(c.evidenceLinks?.factual_input?.length > 0, `${c.id} missing factual_input`);
    assert.ok(c.evidenceLinks?.aesthetic_suggestion?.length > 0, `${c.id} missing aesthetic_suggestion`);
  }
});

await check("regression record: baseline vs arch-a diff and failure trajectory", async () => {
  const manifest = JSON.parse(await readFile(path.join(skillDir, "manifest.json"), "utf8"));
  assert.ok(manifest.regressionRecord?.baselineDiff?.length > 0);
  assert.equal(manifest.regressionRecord?.failureTrajectoryFixed?.id, "REG-TR-M14-SAME-AUTHOR");
});

await check("M14 deduplication, same-author counter-example, V1 seed filtering & unknown-price exclusion", async () => {
  // M14 repeated-author sample (7 notes, 5 unique authors, top author 3/7 = 42.9%)
  const r1 = analyzeTrendSample({
    notes: [
      { noteId: "n1", authorRef: "u1", sponsored: false },
      { noteId: "n2", authorRef: "u1", sponsored: false },
      { noteId: "n3", authorRef: "u1", sponsored: false },
      { noteId: "n4", authorRef: "u2", sponsored: true },
      { noteId: "n5", authorRef: "u3", sponsored: false },
      { noteId: "n6", authorRef: "u4", sponsored: false },
      { noteId: "n7", authorRef: "u5", sponsored: false },
    ],
  });
  assert.equal(r1.uniqueAuthorCount, 5);
  assert.equal(r1.highAuthorConcentration, true);
  assert.equal(r1.sponsoredCount, 1);
  assert.equal(r1.canClaimPlatformWideTrend, false);

  // Counter-example: 2 notes by same author + V1 hot seeds (1 non-fashion)
  const r2 = analyzeTrendSample({
    notes: [
      { noteId: "a1", authorRef: "u_same" },
      { noteId: "a2", authorRef: "u_same" },
    ],
    hotSeeds: [
      { title: "皮毛一体穿搭", fashionRelevant: true },
      { title: "美食探店", fashionRelevant: false },
    ],
  });
  assert.equal(r2.uniqueAuthorCount, 1);
  assert.equal(r2.classification, "small_sample_observation");
  assert.equal(r2.filteredFashionSeedsCount, 1);
  assert.equal(r2.hotSeedsProveSales, false);

  // Missing price excluded from min/max
  const r3 = analyzeTrendSample({
    notes: [{ noteId: "x1", authorRef: "u1" }],
    priceSamples: [
      { priceMinor: 19900, currency: "CNY", priceBasis: "page" },
      { priceMinor: 32900, currency: "CNY", priceBasis: "page" },
      { priceMinor: null, currency: "CNY", priceBasis: null },
    ],
  });
  assert.deepEqual(r3.priceBand, { minMinor: 19900, maxMinor: 32900, unknownPriceCount: 1 });
});

console.log(JSON.stringify({ skill: SKILL_NAME, passed: results.length, failed: 0, checks: results }, null, 2));
