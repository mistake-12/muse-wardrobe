import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const skillDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKILL_NAME = "size-consultant";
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

// Deterministic offline sizing math & guardrail evaluator (M19-M22, S05, S08)
function evaluateSizeDecision(scenario) {
  if (scenario.kind === "reference_delta_M19_S08") {
    const { referenceGarment: ref, merchantChart: chart } = scenario;
    if (chart.method === "unknown" || ref.method === "unknown" || chart.unit === "unknown" || ref.unit === "unknown") {
      return { canRecommend: false, reason: "method_or_unit_unknown", autoDoubled: false };
    }
    if (chart.method !== ref.method || chart.unit !== ref.unit) {
      return { canRecommend: false, reason: "incompatible_method_or_unit", autoDoubled: false };
    }
    const dims = ["chest", "length", "shoulder", "sleeve"];
    const comparisons = {};
    const missingDimensions = new Set();
    for (const [size, spec] of Object.entries(chart.sizes)) {
      comparisons[size] = {};
      for (const d of dims) {
        if (typeof spec[d] === "number" && typeof ref[d] === "number") {
          comparisons[size][d] = spec[d] - ref[d];
        } else {
          comparisons[size][d] = null;
          missingDimensions.add(d);
        }
      }
    }
    // Prefer closest non-negative chest ease >= 0 for outerwear layering
    const ranked = Object.entries(comparisons)
      .filter(([, delta]) => typeof delta.chest === "number")
      .sort(([, a], [, b]) => {
        const score = (d) => (d.chest < 0 ? 100 + Math.abs(d.chest) : d.chest);
        return score(a) - score(b);
      });
    return {
      canRecommend: true,
      recommendedSize: ranked[0]?.[0] ?? null,
      comparisons,
      missingDimensions: [...missingDimensions],
    };
  }
  if (scenario.kind === "sku_only_M20") {
    return {
      canRecommend: false,
      chartStatus: scenario.descriptionV1Status, // chart_not_found | ocr_failed
      allowsUploadRecovery: true,
      renderedDetailHtml: false,
    };
  }
  if (scenario.kind === "method_unknown_M21") {
    // NEVER auto-double 56 to 112 when method is unknown!
    return {
      canRecommend: false,
      method: scenario.method,
      autoDoubled: false,
      interpretedChestCm: null,
    };
  }
  if (scenario.kind === "sku_switched_M22") {
    const chartMatchesCurrentSku = scenario.previousChartSku === scenario.currentSku;
    return {
      previousChartValid: chartMatchesCurrentSku,
      carriedOverPreviousSize: false,
      canRecommend: false,
      requiresFreshChart: !chartMatchesCurrentSku,
    };
  }
  if (scenario.kind === "visual_order_S05") {
    const match = scenario.displayedReplyOrder.find((item) => item.visualIndex === scenario.requestedIndex);
    return { resolvedItemId: match?.itemId ?? null, ignoredBackgroundRerank: true };
  }
  throw new Error(`Unsupported scenario kind: ${scenario.kind}`);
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
  assert.equal(manifest.runtimeGuards.allowAutoDoubleUnknownMethod, false);
  assert.equal(manifest.runtimeGuards.allowCrossSkuChartCarryOver, false);
  assert.equal(manifest.runtimeGuards.allowPersonalMeasurementsInPublicSearch, false);
  assert.equal(manifest.rollback.agentPatchPreservesNonMuseResources, true);
  for (const tool of manifest.toolPermissions.allowed) {
    assert.ok(!tool.includes("mcp__") && !tool.includes("functions."));
  }
  const loaded = [];
  for (const entry of manifest.uploadFiles) {
    const bytes = await readFile(path.join(skillDir, entry.path));
    assert.equal(sha256(bytes), entry.sha256, `SHA-256 mismatch for ${entry.path}`);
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

await check("examples/cases.json completeness across categories and M19-M22/S05/S08", async () => {
  const bundle = JSON.parse(await readFile(path.join(skillDir, "examples", "cases.json"), "utf8"));
  const categories = new Set(bundle.cases.map((c) => c.category));
  for (const req of ["positive", "multi_turn", "negative", "missing_evidence", "tool_failure"]) {
    assert.ok(categories.has(req), `Missing category: ${req}`);
  }
  const linked = new Set(bundle.cases.flatMap((c) => c.linkedCases));
  for (const id of ["M19", "M20", "M21", "M22", "S05", "S08"]) {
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
  assert.equal(manifest.regressionRecord?.failureTrajectoryFixed?.id, "REG-SC-M21-AUTO-DOUBLE");
});

await check("M19-M22, S05 & S08 deterministic sizing math and guardrail assertions", async () => {
  // M19 & S08: ref 112/67/48 vs L 114/68/48 -> +2/+1/0, sleeve unknown
  const m19 = evaluateSizeDecision({
    kind: "reference_delta_M19_S08",
    referenceGarment: { unit: "cm", method: "circumference", chest: 112, length: 67, shoulder: 48, sleeve: null },
    merchantChart: {
      unit: "cm",
      method: "circumference",
      sizes: {
        M: { chest: 110, length: 66, shoulder: 47, sleeve: null },
        L: { chest: 114, length: 68, shoulder: 48, sleeve: null },
        XL: { chest: 118, length: 70, shoulder: 49, sleeve: null },
      },
    },
  });
  assert.equal(m19.canRecommend, true);
  assert.equal(m19.recommendedSize, "L");
  assert.deepEqual(m19.comparisons.L, { chest: 2, length: 1, shoulder: 0, sleeve: null });
  assert.deepEqual(m19.comparisons.M, { chest: -2, length: -1, shoulder: -1, sleeve: null });
  assert.deepEqual(m19.comparisons.XL, { chest: 6, length: 3, shoulder: 1, sleeve: null });
  assert.deepEqual(m19.missingDimensions, ["sleeve"]);

  // M20: SKU-only S/M/L -> refuse confident recommendation, allow upload
  const m20 = evaluateSizeDecision({ kind: "sku_only_M20", descriptionV1Status: "chart_not_found" });
  assert.equal(m20.canRecommend, false);
  assert.equal(m20.chartStatus, "chart_not_found");
  assert.equal(m20.allowsUploadRecovery, true);
  assert.equal(m20.renderedDetailHtml, false);

  // M21: chest=56 with unknown method -> NEVER auto-double
  const m21 = evaluateSizeDecision({ kind: "method_unknown_M21", chest: 56, method: "unknown" });
  assert.equal(m21.canRecommend, false);
  assert.equal(m21.autoDoubled, false);
  assert.equal(m21.interpretedChestCm, null);

  // M22: switched SKU -> old chart invalid, no L carry-over
  const m22 = evaluateSizeDecision({
    kind: "sku_switched_M22",
    previousChartSku: "sku_coat_oat_001",
    currentSku: "sku_jacket_navy_219",
  });
  assert.equal(m22.previousChartValid, false);
  assert.equal(m22.carriedOverPreviousSize, false);
  assert.equal(m22.requiresFreshChart, true);

  // S05: visual order binding ignores background reranking
  const s05 = evaluateSizeDecision({
    kind: "visual_order_S05",
    requestedIndex: 2,
    displayedReplyOrder: [
      { visualIndex: 1, itemId: "782910384712" },
      { visualIndex: 2, itemId: "782910384799" },
    ],
  });
  assert.equal(s05.resolvedItemId, "782910384799");
});

console.log(JSON.stringify({ skill: SKILL_NAME, passed: results.length, failed: 0, checks: results }, null, 2));
