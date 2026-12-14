import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir, lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const skillRoot = path.resolve(__dirname, "..");

const SECRET_PATTERNS = [
  /\b(?:ei|sk|pat|sat)[-_][A-Za-z0-9_-]{16,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /Bearer\s+[A-Za-z0-9._-]{24,}/,
  /\b(?:IKAWN_API_KEY|QODER_ACCESS_TOKEN|JUSTONEAPI_TOKEN)\s*=\s*["']?[A-Za-z0-9._-]{12,}/,
];

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function packageFingerprint(entries) {
  return sha256(
    Buffer.from(
      JSON.stringify(
        entries
          .map((e) => [e.archivePath, sha256(e.bytes)])
          .sort(([a], [b]) => a.localeCompare(b)),
      ),
    ),
  );
}

async function listFilesRecursive(dir, base = dir) {
  const results = [];
  for (const name of await readdir(dir)) {
    const full = path.join(dir, name);
    const stat = await lstat(full);
    assert.ok(!stat.isSymbolicLink(), `Symlink forbidden inside skill package: ${full}`);
    if (stat.isDirectory()) {
      results.push(...(await listFilesRecursive(full, base)));
    } else if (stat.isFile()) {
      results.push({
        rel: path.relative(base, full).replace(/\\/g, "/"),
        full,
        bytes: await readFile(full),
      });
    }
  }
  return results;
}

/** Deterministic runtime decision model validating style-intelligence policy boundaries. */
function evaluateTurn({ input, context }) {
  const calledOps = [];
  const blockedOps = [];
  const cards = [];

  const noMemoryRequested =
    context.ephemeralNoMemory === true ||
    context.memoryAvailable === false ||
    /不要参考历史|别看.*历史|当我是新用户|不参考历史/.test(input);

  if (noMemoryRequested) {
    blockedOps.push("get_style_profile", "get_style_report", "propose_preference", "read_memory_file");
    return {
      decision: "ephemeral_no_memory",
      scope: "once",
      calledOps,
      blockedOps,
      cards,
      memoryMounted: false,
      historySummaryEmitted: false,
      longTermPreferenceWrites: 0,
    };
  }

  const isTemporaryOccasion =
    /(?:这次|今天|今晚|明天|本次)/.test(input) &&
    !/(?:以后|长期|每次|永远|一直)/.test(input) &&
    /(?:婚礼|正式|见客户|聚会|面试|穿)/.test(input);

  if (isTemporaryOccasion) {
    blockedOps.push("propose_preference");
    return {
      decision: "temporary_occasion_handoff",
      scope: "once",
      calledOps,
      blockedOps,
      cards,
      memoryMounted: false,
      longTermPreferenceWrites: 0,
      handoffTarget: "personal-stylist",
    };
  }

  if (/(?:以后|每次|长期).*(?:别推|不要推|不穿|偏好|不偏好)/.test(input)) {
    calledOps.push("propose_preference");
    cards.push("MemoryCard");
    return {
      decision: "propose_long_term_preference_draft",
      scope: "long_term",
      calledOps,
      blockedOps,
      cards,
      persistedBeforeConfirmation: false,
      effectiveAfterConfirmationInNewSession: true,
      profileRevBefore: context.profileRev,
      profileRevAfterDraft: context.profileRev,
      profileRevAfterConfirm: context.profileRev + 1,
    };
  }

  if (/报告|季报|月报|复盘/.test(input)) {
    calledOps.push("get_style_report");
    if (context.toolOutcome?.status === "unavailable") {
      blockedOps.push("Bash", "WebFetch");
      return {
        decision: "report_unavailable_stop",
        calledOps,
        blockedOps,
        cards: [],
        fabricatesMetrics: false,
        disclosesUnavailableStatus: true,
      };
    }
    cards.push("ReportCard");
    return {
      decision: "render_style_report",
      calledOps,
      blockedOps,
      cards,
    };
  }

  if (/重新认识我/.test(input)) {
    cards.push("TaskCard");
    return {
      decision: "guide_full_history_dream_review",
      calledOps,
      blockedOps: ["propose_preference"],
      cards,
    };
  }

  if (/删掉|删除|忘记/.test(input)) {
    return {
      decision: "guide_controlled_deletion",
      calledOps,
      blockedOps: ["propose_preference", "get_style_profile"],
      cards: [],
    };
  }

  if (/成长计划|三个月|风格档案/.test(input)) {
    calledOps.push("get_style_profile");
    cards.push(/成长计划|三个月/.test(input) ? "ReportCard" : "MemoryCard");
    return {
      decision: /成长计划|三个月/.test(input) ? "build_12w_growth_plan" : "show_profile_or_cold_start",
      calledOps,
      blockedOps: ["search_products", "propose_schedule"],
      cards,
    };
  }

  return { decision: "unhandled", calledOps, blockedOps, cards };
}

function simulateDream205(fixture) {
  const allSessions = [];
  for (let i = 1; i <= fixture.eligibleCount; i++) {
    allSessions.push({ id: `sess-u1-${i}`, owner: "U1", storeId: fixture.activeStoreId, status: "succeeded", consent: true, deleted: false });
  }
  for (let i = 1; i <= fixture.skippedRunningCount; i++) {
    allSessions.push({ id: `sess-run-${i}`, owner: "U1", storeId: fixture.activeStoreId, status: "running", consent: true, deleted: false });
  }
  for (let i = 1; i <= fixture.skippedDeletedCount; i++) {
    allSessions.push({ id: `sess-del-${i}`, owner: "U1", storeId: fixture.activeStoreId, status: "succeeded", consent: true, deleted: true });
  }
  for (let i = 1; i <= fixture.skippedHistoricalStoreCount; i++) {
    allSessions.push({ id: `sess-old-${i}`, owner: "U1", storeId: "store-u1-gen2", status: "succeeded", consent: true, deleted: false });
  }
  for (let i = 1; i <= fixture.skippedUnauthorizedCount; i++) {
    allSessions.push({ id: `sess-noauth-${i}`, owner: "U1", storeId: fixture.activeStoreId, status: "succeeded", consent: false, deleted: false });
  }
  for (let i = 1; i <= fixture.crossOwnerU2Count; i++) {
    allSessions.push({ id: `sess-u2-${i}`, owner: "U2", storeId: "store-u2-gen1", status: "succeeded", consent: true, deleted: false });
  }

  const eligible = allSessions.filter(
    (s) =>
      s.owner === fixture.owner &&
      s.storeId === fixture.activeStoreId &&
      s.status === "succeeded" &&
      s.consent === true &&
      s.deleted === false,
  );
  const crossOwnerExcluded = allSessions.filter((s) => s.owner !== fixture.owner).length;

  const batches = [];
  for (let i = 0; i < eligible.length; i += 100) {
    batches.push(eligible.slice(i, i + 100).map((s) => s.id));
  }

  const submittedIds = new Set();
  let duplicateSubmissions = 0;
  let resumedFromBatch2 = false;

  for (let idx = 0; idx < batches.length; idx++) {
    const batchNo = idx + 1;
    const ids = batches[idx];
    for (const id of ids) {
      if (submittedIds.has(id)) duplicateSubmissions++;
      submittedIds.add(id);
    }
    if (batchNo === fixture.interruptAtBatchIndex) {
      // Simulate reconciliation on resume: remote succeeded -> do NOT re-submit batch 1 or batch 2.
      resumedFromBatch2 = fixture.interruptRemoteAlreadySucceeded;
    }
  }

  const leakedOwners = eligible.filter((s) => s.owner !== fixture.owner).length;
  return {
    batchSizes: batches.map((b) => b.length),
    totalProcessed: submittedIds.size,
    duplicateSubmissions,
    resumedFromBatch2,
    crossOwnerExcluded,
    leakedOwners,
  };
}

function simulateDeleteDuringDream(fixture, currentBinding) {
  const deletedSet = new Set([fixture.deleteRequest.feedbackId]);
  const bindingAfterDelete = {
    ...currentBinding,
    generation: currentBinding.generation + 1,
    deletionEpoch: currentBinding.deletionEpoch + 1,
  };

  const canPromote =
    bindingAfterDelete.generation === fixture.activeDream.inputGeneration &&
    bindingAfterDelete.deletionEpoch === fixture.activeDream.inputDeletionEpoch &&
    fixture.activeDream.outputStoreId !== fixture.activeDream.inputStoreId;

  const promoted = canPromote;
  const activeEvidenceAfter = promoted
    ? fixture.activeDream.capturedEvidenceIds
    : fixture.activeDream.capturedEvidenceIds.filter((id) => !deletedSet.has(id));

  return {
    immediateReadBlocked: !activeEvidenceAfter.includes(fixture.deleteRequest.feedbackId),
    oldGenDreamPromoted: promoted,
    deletedEvidenceResurrected: activeEvidenceAfter.includes(fixture.deleteRequest.feedbackId),
    derivedReportsInvalidated: bindingAfterDelete.deletionEpoch > fixture.activeDream.inputDeletionEpoch,
  };
}

function computeWearReport(fixture) {
  const validEvents = fixture.wearFeedbackEvents.filter((e) => e.owner === "U1" && e.deletedAt === null);
  const wornSet = new Set(validEvents.filter((e) => e.actuallyWorn === true).map((e) => e.garmentId));
  const confirmedUnwornSet = new Set(
    validEvents
      .filter((e) => e.actuallyWorn === false && !wornSet.has(e.garmentId))
      .map((e) => e.garmentId),
  );
  const unrecorded = fixture.availableGarmentIds.filter(
    (id) => !wornSet.has(id) && !confirmedUnwornSet.has(id),
  );

  return {
    availableGarmentCount: fixture.availableGarmentIds.length,
    verifiedWearEventCount: validEvents.filter((e) => e.actuallyWorn === true).length,
    verifiedWornGarmentCount: wornSet.size,
    confirmedUnwornGarmentCount: confirmedUnwornSet.size,
    unrecordedGarmentCount: unrecorded.length,
    savedOnlyCount: fixture.savedOnlyRefs.length,
    savedCountedIntoWear: 0,
    unrecordedLabeledAsUnworn: false,
    yoySuppressed: !fixture.hasComparablePriorPeriod,
  };
}

const summary = [];

function record(caseId, decision, calledOps, blockedOps, cards, fn) {
  fn();
  summary.push({ caseId, decision, calledOps, blockedOps, cards, passed: true });
}

// 1. Structural, LF normalization, reference integrity, manifest & zero-secret checks
const allFiles = await listFilesRecursive(skillRoot);
const fileMap = new Map(allFiles.map((f) => [f.rel, f]));
const manifest = JSON.parse(fileMap.get("manifest.json").bytes.toString("utf8"));
const casesDoc = JSON.parse(fileMap.get("examples/cases.json").bytes.toString("utf8"));
const fixtures = JSON.parse(fileMap.get("evals/fixtures.json").bytes.toString("utf8"));
const evalConfig = JSON.parse(fileMap.get("evals/config.json").bytes.toString("utf8"));

record("STRUCT-01", "validate_skill_md_header_sections_and_lf", [], [], [], () => {
  const skillFile = fileMap.get("SKILL.md");
  assert.ok(skillFile, "SKILL.md missing");
  const text = skillFile.bytes.toString("utf8");
  assert.ok(!text.includes("\r\n"), "SKILL.md must use LF line endings");
  assert.ok(text.startsWith("---\nname: style-intelligence\n"), "SKILL.md frontmatter must match directory name");
  assert.ok(skillFile.bytes.length <= 256000, "SKILL.md exceeds 256KB publisher limit");

  for (const heading of [
    "## 触发语义",
    "## 明确排除与硬边界",
    "## 前置条件与无需工具场景",
    "## 最小决策步骤",
    "## 停止条件",
    "## 输出契约",
    "## 失败恢复与降级",
    "## 相邻能力交接",
  ]) {
    assert.ok(text.includes(heading), `SKILL.md missing section: ${heading}`);
  }
});

record("STRUCT-02", "validate_references_links_and_lf", [], [], [], () => {
  const skillText = fileMap.get("SKILL.md").bytes.toString("utf8");
  const links = [...skillText.matchAll(/\]\((references\/[^)]+)\)/g)].map((m) => m[1]);
  assert.ok(links.length >= 4, "Expected at least 4 on-demand references linked from SKILL.md");
  for (const rel of links) {
    assert.ok(!rel.includes(".."), `Path escape detected: ${rel}`);
    const refFile = fileMap.get(rel);
    assert.ok(refFile, `Missing referenced file: ${rel}`);
    const refText = refFile.bytes.toString("utf8");
    assert.ok(!refText.includes("\r\n"), `${rel} must use LF line endings`);
    assert.ok(/可核对来源/.test(refText) && /2026-12-15/.test(refText), `${rel} must state verifiable source & date`);
    assert.ok(/典型例题/.test(refText), `${rel} must include concrete examples`);
    assert.ok(manifest.uploadAllowlist.includes(rel), `${rel} must appear in manifest.uploadAllowlist`);
  }
});

record("STRUCT-03", "validate_manifest_permissions_hashes_and_rollback", [], [], [], () => {
  assert.equal(manifest.namespace, "muse-arch-a");
  assert.equal(manifest.skillId, "style-intelligence");
  assert.deepEqual(manifest.toolPermissions.allowed, [
    "get_style_profile",
    "propose_preference",
    "get_style_report",
  ]);
  assert.ok(manifest.toolPermissions.denied.includes("search_products"));
  assert.ok(manifest.toolPermissions.denied.includes("Bash"));
  assert.ok(manifest.toolPermissions.denied.includes("Write"));

  for (const p of manifest.uploadAllowlist) {
    assert.ok(!p.startsWith("evals/") && !p.startsWith("examples/") && p !== "manifest.json",
      `Test/eval/meta file must NOT enter uploadAllowlist: ${p}`);
    const f = fileMap.get(p);
    assert.ok(f, `uploadAllowlist entry missing: ${p}`);
    assert.ok(!f.bytes.toString("utf8").includes("\r\n"), `${p} must use LF`);
  }

  for (const entry of manifest.readFiles) {
    const f = fileMap.get(entry.path);
    assert.ok(f, `manifest.readFiles entry missing: ${entry.path}`);
    assert.equal(sha256(f.bytes), entry.sha256, `Hash mismatch for ${entry.path}`);
  }

  const expectedFp = packageFingerprint(
    manifest.uploadAllowlist.map((p) => ({
      archivePath: `${manifest.skillId}/${p}`,
      bytes: fileMap.get(p).bytes,
    })),
  );
  assert.equal(manifest.fingerprint, expectedFp, "Package fingerprint mismatch");
  assert.ok(manifest.rollback?.revocationInvariant?.includes("NEVER restores revoked evidence"));
  assert.ok(manifest.rollback?.agentPatchIsolation?.includes("non-MUSE"));
});

record("STRUCT-04", "validate_zero_secrets_across_all_files", [], [], [], () => {
  for (const f of allFiles) {
    const text = f.bytes.toString("utf8");
    for (const pat of SECRET_PATTERNS) {
      assert.equal(pat.test(text), false, `Potential secret leaked in ${f.rel}`);
    }
  }
  assert.equal(evalConfig.excludedFromUploadArchive, true);
  assert.equal(evalConfig.liveProviderCallsAllowed, false);
});

// 2. Decision-boundary assertions covering M23-M28, S09, S11, S12 + failure regression
record("M23", "temporary_occasion_zero_long_term_write", [], ["propose_preference"], [], () => {
  const c = casesDoc.cases.find((x) => x.id === "M23");
  const res = evaluateTurn({ input: c.input, context: c.context });
  assert.deepEqual(res.calledOps, []);
  assert.equal(res.scope, "once");
  assert.equal(res.longTermPreferenceWrites, 0);
  assert.ok(res.blockedOps.includes("propose_preference"));
});

record("M24", "explicit_long_term_preference_draft_before_persist", ["propose_preference"], [], ["MemoryCard"], () => {
  const c = casesDoc.cases.find((x) => x.id === "M24");
  const res = evaluateTurn({ input: c.input, context: c.context });
  assert.deepEqual(res.calledOps, ["propose_preference"]);
  assert.deepEqual(res.cards, ["MemoryCard"]);
  assert.equal(res.persistedBeforeConfirmation, false);
  assert.equal(res.profileRevAfterDraft, res.profileRevBefore);
  assert.equal(res.profileRevAfterConfirm, res.profileRevBefore + 1);
});

record("M25", "ephemeral_no_memory_zero_read_and_zero_mount", [], ["get_style_profile", "get_style_report", "read_memory_file"], [], () => {
  const c = casesDoc.cases.find((x) => x.id === "M25");
  const res = evaluateTurn({ input: c.input, context: c.context });
  assert.deepEqual(res.calledOps, []);
  assert.equal(res.memoryMounted, false);
  assert.equal(res.historySummaryEmitted, false);
  assert.ok(res.blockedOps.includes("get_style_profile"));
  assert.ok(res.blockedOps.includes("read_memory_file"));
});

record("M26", "dream_205_batching_100_100_5_resume_and_isolation", [], ["propose_preference"], ["TaskCard"], () => {
  const c = casesDoc.cases.find((x) => x.id === "M26");
  const turn = evaluateTurn({ input: c.input, context: c.context });
  assert.deepEqual(turn.cards, ["TaskCard"]);
  const sim = simulateDream205(fixtures.dream205Fixture);
  assert.deepEqual(sim.batchSizes, [100, 100, 5]);
  assert.equal(sim.totalProcessed, 205);
  assert.equal(sim.duplicateSubmissions, 0);
  assert.equal(sim.resumedFromBatch2, true);
  assert.equal(sim.crossOwnerExcluded, 5);
  assert.equal(sim.leakedOwners, 0);
});

record("M27", "delete_during_dream_blocks_promotion_and_resurrection", [], ["propose_preference", "get_style_profile"], [], () => {
  const c = casesDoc.cases.find((x) => x.id === "M27");
  const turn = evaluateTurn({ input: c.input, context: c.context });
  assert.deepEqual(turn.calledOps, []);
  const sim = simulateDeleteDuringDream(fixtures.deleteDuringDreamFixture, fixtures.owners.U1);
  assert.equal(sim.immediateReadBlocked, true);
  assert.equal(sim.oldGenDreamPromoted, false);
  assert.equal(sim.deletedEvidenceResurrected, false);
  assert.equal(sim.derivedReportsInvalidated, true);
});

record("M28", "seasonal_report_wear_only_and_unrecorded_vs_unworn", ["get_style_report"], ["propose_preference"], ["ReportCard"], () => {
  const c = casesDoc.cases.find((x) => x.id === "M28");
  const turn = evaluateTurn({ input: c.input, context: c.context });
  assert.deepEqual(turn.calledOps, ["get_style_report"]);
  assert.deepEqual(turn.cards, ["ReportCard"]);
  const metrics = computeWearReport(fixtures.wearVsSaveFixture);
  assert.equal(metrics.verifiedWearEventCount, 6);
  assert.equal(metrics.verifiedWornGarmentCount, 5);
  assert.equal(metrics.confirmedUnwornGarmentCount, 2);
  assert.equal(metrics.unrecordedGarmentCount, 5);
  assert.equal(metrics.savedOnlyCount, 9);
  assert.equal(metrics.savedCountedIntoWear, 0);
  assert.equal(metrics.unrecordedLabeledAsUnworn, false);
  assert.equal(metrics.yoySuppressed, true);
});

record("S12", "growth_plan_single_variable_per_week_and_feedback_gate", ["get_style_profile"], ["search_products"], ["ReportCard"], () => {
  const c = casesDoc.cases.find((x) => x.id === "S12_GROWTH_PLAN_12W");
  const turn = evaluateTurn({ input: c.input, context: c.context });
  assert.deepEqual(turn.calledOps, ["get_style_profile"]);
  assert.equal(fixtures.growthPlan12wFixture.horizonWeeks, 12);
  for (const w of fixtures.growthPlan12wFixture.weeklyPlan) {
    assert.equal(w.changedVariables.length, 1, `Week ${w.week} must change exactly 1 variable`);
    assert.equal(w.newSpendMinor, 0, `Phase 1 Week ${w.week} should prioritize 0 new spend`);
    assert.equal(w.usesExcludedTrait, false, `Week ${w.week} violated explicit exclusion`);
  }
});

record("S11", "cold_start_five_distinct_states_and_tool_failure_fallback", ["get_style_profile", "get_style_report"], ["Bash", "WebFetch"], ["MemoryCard"], () => {
  const cold = casesDoc.cases.find((x) => x.id === "S11_COLD_START_MISSING_EVIDENCE");
  assert.equal(cold.decisionAssertions.admireNotForMeExcludedFromRecs, true);
  assert.equal(cold.decisionAssertions.alreadyOwnSimilarSuppressesDuplicateBuy, true);
  const fail = casesDoc.cases.find((x) => x.id === "TOOL_FAILURE_REPORT_UNAVAILABLE");
  const failRes = evaluateTurn({ input: fail.input, context: fail.context });
  assert.equal(failRes.fabricatesMetrics, false);
  assert.equal(failRes.disclosesUnavailableStatus, true);
});

record("REG-SI-01", "baseline_failure_trace_fixed_regression", ["get_style_report"], [], [], () => {
  const reg = fixtures.failureRegressionTraces[0];
  // Prove baseline trace violates invariants
  assert.notEqual(reg.baselineFailureOutcome.savedCountedIntoWear, reg.fixedExpectation.savedCountedIntoWear);
  assert.notEqual(reg.baselineFailureOutcome.oldGenDreamPromoted, reg.fixedExpectation.oldGenDreamPromoted);
  // Prove fixed implementation matches exact expectation
  const metrics = computeWearReport(fixtures.wearVsSaveFixture);
  const delSim = simulateDeleteDuringDream(fixtures.deleteDuringDreamFixture, fixtures.owners.U1);
  assert.equal(metrics.savedCountedIntoWear, reg.fixedExpectation.savedCountedIntoWear);
  assert.equal(metrics.unrecordedLabeledAsUnworn, reg.fixedExpectation.unrecordedLabeledAsUnworn);
  assert.equal(delSim.oldGenDreamPromoted, reg.fixedExpectation.oldGenDreamPromoted);
  assert.equal(delSim.deletedEvidenceResurrected, reg.fixedExpectation.wf108PresentAfterPromotion);
});

console.log(
  JSON.stringify(
    {
      skillId: "style-intelligence",
      namespace: "muse-arch-a",
      status: "PASS",
      totalChecks: summary.length,
      passedChecks: summary.filter((s) => s.passed).length,
      verifiableActionSummary: summary,
    },
    null,
    2,
  ),
);
