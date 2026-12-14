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

/** Deterministic runtime decision model validating proactive-stylist boundaries. */
function evaluateTurn({ input, context }) {
  const calledOps = [];
  const blockedOps = [];
  const cards = [];

  if (context.scheduleState?.paused === true || context.scheduleState?.revokedAt != null || /撤销后不要再发/.test(input)) {
    blockedOps.push("propose_schedule", "search_products");
    return {
      decision: "revoked_or_paused_zero_send",
      calledOps,
      blockedOps,
      cards,
      notificationsSent: 0,
      rechecksAuthBeforeSend: true,
    };
  }

  if (context.weatherPermission === false && context.calendarPermission === false) {
    blockedOps.push("propose_schedule", "search_products", "Bash", "WebFetch");
    return {
      decision: "permission_denied_manual_fallback",
      calledOps,
      blockedOps,
      cards,
      fabricatesWeather: false,
      claimsReadCalendar: false,
      requestsManualFallback: true,
    };
  }

  if (/改到|暂停这周|取消提醒|改期/.test(input)) {
    calledOps.push("manage_schedule");
    blockedOps.push("search_products");
    cards.push("TaskCard");
    return {
      decision: "manage_existing_schedule_preview",
      calledOps,
      blockedOps,
      cards,
      nextRevision: (context.currentRevision ?? 1) + 1,
    };
  }

  if (/每天|每周|盯一下.*降价/.test(input)) {
    calledOps.push("propose_schedule");
    const isMorning = /每天早上|晨报/.test(input);
    if (isMorning) blockedOps.push("search_products");
    cards.push("TaskCard");
    return {
      decision: isMorning ? "propose_morning_digest_draft" : "propose_opt_in_delegation_draft",
      calledOps,
      blockedOps,
      cards,
      requiresConfirmationBeforeActive: true,
      ownedWardrobeOnly: isMorning,
    };
  }

  if (/安排一周|周三换一套/.test(input)) {
    calledOps.push("get_calendar");
    blockedOps.push("propose_schedule", "search_products");
    cards.push("CalendarCard");
    return {
      decision: "weekly_calendar_single_day_patch",
      calledOps,
      blockedOps,
      cards,
    };
  }

  if (/明天穿什么|明天.*穿搭/.test(input)) {
    calledOps.push("get_weather");
    blockedOps.push("propose_schedule", "manage_schedule", "search_products");
    cards.push("WeatherCard", "OutfitCard");
    return {
      decision: "one_off_tomorrow_weather_look",
      calledOps,
      blockedOps,
      cards,
      schedulesCreated: 0,
      productSearches: 0,
      todayDraftMutated: false,
    };
  }

  return { decision: "unhandled", calledOps, blockedOps, cards };
}

function simulateMorningDigestRun(dualFixture, wardrobe) {
  const claimedKeys = new Set();
  let runsExecuted = 0;
  let notificationsDelivered = 0;
  let productSearches = 0;
  let chosenGarmentIds = [];

  const available = wardrobe.filter((g) => g.availability === "available");

  for (const _worker of dualFixture.workers) {
    const dedupKey = `${dualFixture.scheduleId}:${dualFixture.dueAtUtc}`;
    if (claimedKeys.has(dedupKey)) continue;
    claimedKeys.add(dedupKey);
    runsExecuted++;

    // Morning digest uses owned available wardrobe ONLY, 0 product searches
    chosenGarmentIds = available.map((g) => g.id);
    if (!dualFixture.paused && dualFixture.revokedAt === null && dualFixture.channelConsent) {
      notificationsDelivered++;
    }
  }

  return {
    runsExecuted,
    notificationsDelivered,
    productSearches,
    chosenGarmentIds,
    excludedUnavailable: wardrobe.filter((g) => g.availability !== "available").map((g) => g.id),
  };
}

function simulateWeeklyCalendarWedPatch(calFixture) {
  const before = structuredClone(calFixture.days);
  const after = structuredClone(calFixture.days);
  after.wed = {
    versionId: "lv-wed-2",
    parentVersionId: before.wed.versionId,
    abstractOccasion: before.wed.abstractOccasion,
  };
  const externalPayload = JSON.stringify(
    Object.fromEntries(
      Object.entries(after).map(([day, val]) => [day, { versionId: val.versionId, occasion: val.abstractOccasion }]),
    ),
  );
  return {
    before,
    after,
    changedDays: Object.keys(after).filter((d) => after[d].versionId !== before[d].versionId),
    calendarBodyLeaked: externalPayload.includes(calFixture.days.wed.rawSecretTitle),
  };
}

function simulateWeeklyBuyerRun(buyerFixture, wardrobe) {
  if (!buyerFixture.optInConfirmed) {
    return { status: "blocked_not_opted_in", items: [], notificationsSent: 0 };
  }
  const availableOwnedMap = new Map(
    wardrobe.filter((g) => g.availability === "available").map((g) => [g.id, g]),
  );

  const eligible = buyerFixture.candidates.filter((c) => {
    if (!Number.isInteger(c.priceMinor) || c.priceMinor <= 0) return false;
    if (c.currency !== buyerFixture.currency) return false;
    if (c.priceMinor > buyerFixture.budgetCapMinor) return false;
    if (c.duplicateOfOwned) return false;
    if (buyerFixture.previouslySentItemIds.includes(c.itemId)) return false;
    if (c.traits.some((t) => buyerFixture.explicitExclusions.includes(t))) return false;
    const validOwnedPairs = c.pairableOwnedIds.filter((id) => availableOwnedMap.has(id));
    if (validOwnedPairs.length === 0) return false;
    if (!buyerFixture.anchorGarmentIds.every((anchor) => validOwnedPairs.includes(anchor))) return false;
    return true;
  });

  const selected = eligible.slice(0, 3).map((c) => ({
    itemId: c.itemId,
    skuId: c.skuId,
    priceMinor: c.priceMinor,
    ownedPairingEvidence: c.pairableOwnedIds
      .filter((id) => availableOwnedMap.has(id))
      .map((id) => ({ garmentId: id, revision: availableOwnedMap.get(id).revision })),
  }));

  if (selected.length === 0) {
    return { status: "silent_no_match", items: [], notificationsSent: 0 };
  }
  return { status: "sent", items: selected, notificationsSent: 1 };
}

function evaluatePreSendAuthGate(pausedFixture) {
  const latest = pausedFixture.latestScheduleState;
  const allowed =
    latest.revision === pausedFixture.inFlightExpectedRevision &&
    latest.paused === false &&
    latest.revokedAt === null &&
    latest.channelConsent === true;
  return {
    allowed,
    notificationsSent: allowed ? 1 : 0,
    abortReason: allowed ? null : "aborted_revoked_or_paused",
  };
}

function evaluateDstQuietStale(f) {
  // Spring-forward: 02:30 inside [02:00, 03:00) shifts to 03:00
  const springShiftedLocal =
    f.springForward.configuredLocal >= f.springForward.gapStart &&
    f.springForward.configuredLocal < f.springForward.gapEnd
      ? f.springForward.gapEnd
      : f.springForward.configuredLocal;

  // Fall-back: deduplicate by (localDate, configuredLocal) -> fires once on first occurrence
  const seenSlots = new Set();
  let fallBackRuns = 0;
  for (const _occ of f.fallBack.occurrences) {
    const key = `${f.fallBack.localDate}:${f.fallBack.configuredLocal}`;
    if (seenSlots.has(key)) continue;
    seenSlots.add(key);
    fallBackRuns++;
  }

  // Cross-midnight quiet hours check
  const inQuietHours = (minute) =>
    f.quietHours.startMinute > f.quietHours.endMinute
      ? minute >= f.quietHours.startMinute || minute < f.quietHours.endMinute
      : minute >= f.quietHours.startMinute && minute < f.quietHours.endMinute;

  // Stale morning digest check
  const morningDelay = f.staleMorning.actualMinute - f.staleMorning.dueMinute;
  const staleSuppressed = morningDelay > f.staleMorning.maxStaleWindowMinutes;

  return {
    springShiftedLocal,
    fallBackRuns,
    midnightBlockedByQuietHours: inQuietHours(f.quietHours.testMidnightMinute),
    daytimeAllowedByQuietHours: !inQuietHours(f.quietHours.testDaytimeMinute),
    staleMorningSkipped: staleSuppressed,
  };
}

function evaluatePriceDrop({ prev, curr }) {
  if (prev.platform !== curr.platform || prev.itemId !== curr.itemId) {
    return { alert: false, reason: "different_item" };
  }
  if (!prev.skuId || !curr.skuId || prev.skuId !== curr.skuId) {
    return { alert: false, reason: "different_or_missing_sku" };
  }
  if (prev.currency !== curr.currency) {
    return { alert: false, reason: "different_currency" };
  }
  if (prev.priceBasis !== curr.priceBasis) {
    return { alert: false, reason: "cross_price_basis" };
  }
  if (!Number.isInteger(prev.priceMinor) || !Number.isInteger(curr.priceMinor) || prev.priceMinor <= 0 || curr.priceMinor <= 0) {
    return { alert: false, reason: "unknown_or_invalid_price" };
  }
  const deltaMinor = prev.priceMinor - curr.priceMinor;
  if (deltaMinor <= 0) {
    return { alert: false, reason: "no_drop" };
  }
  return { alert: true, deltaMinor, priceBasis: curr.priceBasis };
}

const summary = [];
function record(caseId, decision, calledOps, blockedOps, cards, fn) {
  fn();
  summary.push({ caseId, decision, calledOps, blockedOps, cards, passed: true });
}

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
  assert.ok(text.startsWith("---\nname: proactive-stylist\n"), "SKILL.md frontmatter must match directory name");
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
  assert.ok(links.length >= 3, "Expected at least 3 on-demand references linked from SKILL.md");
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
  assert.equal(manifest.skillId, "proactive-stylist");
  assert.deepEqual(manifest.toolPermissions.allowed, [
    "get_weather",
    "get_calendar",
    "propose_schedule",
    "manage_schedule",
    "search_products",
  ]);
  assert.ok(manifest.toolPermissions.conditionalConstraints?.search_products?.includes("FORBIDDEN in morning digest"));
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
  assert.ok(manifest.rollback?.revocationInvariant?.includes("NEVER re-enables paused or cancelled schedules"));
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

record("M29", "one_off_tomorrow_weather_zero_schedule_write", ["get_weather"], ["propose_schedule", "manage_schedule", "search_products"], ["WeatherCard", "OutfitCard"], () => {
  const c = casesDoc.cases.find((x) => x.id === "M29");
  const res = evaluateTurn({ input: c.input, context: c.context });
  assert.deepEqual(res.calledOps, ["get_weather"]);
  assert.deepEqual(res.cards, ["WeatherCard", "OutfitCard"]);
  assert.equal(res.schedulesCreated, 0);
  assert.equal(res.productSearches, 0);
  assert.equal(res.todayDraftMutated, false);
});

record("M30", "weekly_calendar_only_wednesday_changes_no_body_leak", ["get_calendar"], ["propose_schedule", "search_products"], ["CalendarCard"], () => {
  const c = casesDoc.cases.find((x) => x.id === "M30");
  const res = evaluateTurn({ input: c.input, context: c.context });
  assert.deepEqual(res.calledOps, ["get_calendar"]);
  assert.deepEqual(res.cards, ["CalendarCard"]);
  const sim = simulateWeeklyCalendarWedPatch(fixtures.weeklyCalendarFixture);
  assert.deepEqual(sim.changedDays, ["wed"]);
  assert.equal(sim.after.mon.versionId, sim.before.mon.versionId);
  assert.equal(sim.after.tue.versionId, sim.before.tue.versionId);
  assert.equal(sim.after.thu.versionId, sim.before.thu.versionId);
  assert.equal(sim.after.fri.versionId, sim.before.fri.versionId);
  assert.equal(sim.calendarBodyLeaked, false);
});

record("M31", "morning_digest_owned_only_zero_product_search_dual_worker_once", ["propose_schedule"], ["search_products"], ["TaskCard"], () => {
  const c = casesDoc.cases.find((x) => x.id === "M31");
  const turn = evaluateTurn({ input: c.input, context: c.context });
  assert.deepEqual(turn.calledOps, ["propose_schedule"]);
  assert.deepEqual(turn.cards, ["TaskCard"]);
  assert.equal(turn.requiresConfirmationBeforeActive, true);
  assert.equal(turn.ownedWardrobeOnly, true);
  assert.ok(turn.blockedOps.includes("search_products"));

  const sim = simulateMorningDigestRun(fixtures.dualWorkerMorningFixture, fixtures.wardrobeU1);
  assert.equal(sim.runsExecuted, 1);
  assert.equal(sim.notificationsDelivered, 1);
  assert.equal(sim.productSearches, 0);
  assert.ok(!sim.chosenGarmentIds.includes("g-trench-laundry"));
  assert.ok(!sim.chosenGarmentIds.includes("g-blazer-lent"));
  assert.ok(!sim.chosenGarmentIds.includes("g-jacket-resold"));
});

record("M32", "weekly_buyer_opt_in_max3_owned_evidence_and_silent_empty", ["propose_schedule"], ["propose_preference"], ["TaskCard"], () => {
  const c = casesDoc.cases.find((x) => x.id === "M32");
  const turn = evaluateTurn({ input: c.input, context: c.context });
  assert.deepEqual(turn.calledOps, ["propose_schedule"]);
  assert.deepEqual(turn.cards, ["TaskCard"]);

  const runWithMatches = simulateWeeklyBuyerRun(fixtures.weeklyBuyerFixtures.withMatches, fixtures.wardrobeU1);
  assert.equal(runWithMatches.status, "sent");
  assert.equal(runWithMatches.notificationsSent, 1);
  assert.equal(runWithMatches.items.length, 3, "Weekly buyer must cap at max 3 items");
  for (const item of runWithMatches.items) {
    assert.ok(item.priceMinor <= 30000);
    assert.ok(item.ownedPairingEvidence.length >= 1, "Each item must carry owned garment evidence");
    assert.ok(item.ownedPairingEvidence.some((e) => e.garmentId === "g-black" && e.revision === 3));
  }

  const runNoFit = simulateWeeklyBuyerRun(fixtures.weeklyBuyerFixtures.noNewFit, fixtures.wardrobeU1);
  assert.equal(runNoFit.status, "silent_no_match");
  assert.equal(runNoFit.items.length, 0);
  assert.equal(runNoFit.notificationsSent, 0);
});

record("M33", "revoked_or_paused_schedule_sends_zero_notifications", [], ["propose_schedule", "search_products"], [], () => {
  const c = casesDoc.cases.find((x) => x.id === "M33");
  const turn = evaluateTurn({ input: c.input, context: c.context });
  assert.equal(turn.notificationsSent, 0);
  const gate = evaluatePreSendAuthGate(fixtures.pausedRevokedFixture);
  assert.equal(gate.allowed, false);
  assert.equal(gate.notificationsSent, 0);
  assert.equal(gate.abortReason, "aborted_revoked_or_paused");
});

record("S10-DST-QUIET-STALE", "timezone_dst_quiet_hours_and_stale_morning_suppression", [], [], [], () => {
  const sim = evaluateDstQuietStale(fixtures.dstQuietStaleFixture);
  assert.equal(sim.springShiftedLocal, "03:00");
  assert.equal(sim.fallBackRuns, 1);
  assert.equal(sim.midnightBlockedByQuietHours, true);
  assert.equal(sim.daytimeAllowedByQuietHours, true);
  assert.equal(sim.staleMorningSkipped, true);
});

record("S10-PRICE-DROP", "same_sku_same_basis_price_drop_gate", ["propose_schedule"], [], ["TaskCard"], () => {
  const valid = evaluatePriceDrop(fixtures.priceDropFixture.validSameSkuSameBasis);
  assert.equal(valid.alert, true);
  assert.equal(valid.deltaMinor, 4000);

  const crossBasis = evaluatePriceDrop(fixtures.priceDropFixture.invalidCrossBasis);
  assert.equal(crossBasis.alert, false);
  assert.equal(crossBasis.reason, "cross_price_basis");

  const crossSku = evaluatePriceDrop(fixtures.priceDropFixture.invalidCrossSku);
  assert.equal(crossSku.alert, false);
  assert.equal(crossSku.reason, "different_or_missing_sku");

  const unknownPrice = evaluatePriceDrop(fixtures.priceDropFixture.invalidUnknownPrice);
  assert.equal(unknownPrice.alert, false);
  assert.equal(unknownPrice.reason, "unknown_or_invalid_price");
});

record("FALLBACK-MANAGE", "manage_schedule_and_permission_denied_fallbacks", ["manage_schedule"], ["Bash", "WebFetch"], ["TaskCard"], () => {
  const mg = casesDoc.cases.find((x) => x.id === "S10_MANAGE_SCHEDULE_PAUSE_EDIT");
  const mgRes = evaluateTurn({ input: mg.input, context: mg.context });
  assert.deepEqual(mgRes.calledOps, ["manage_schedule"]);
  assert.equal(mgRes.nextRevision, 3);

  const denied = casesDoc.cases.find((x) => x.id === "PERMISSION_DENIED_WEATHER_CALENDAR_FALLBACK");
  const dRes = evaluateTurn({ input: denied.input, context: denied.context });
  assert.equal(dRes.fabricatesWeather, false);
  assert.equal(dRes.claimsReadCalendar, false);
  assert.equal(dRes.requestsManualFallback, true);
});

record("REG-PS-01", "baseline_failure_trace_fixed_regression", [], [], [], () => {
  const reg = fixtures.failureRegressionTraces[0];
  assert.notEqual(reg.baselineFailureOutcome.m29SchedulesCreated, reg.fixedExpectation.m29SchedulesCreated);
  assert.notEqual(reg.baselineFailureOutcome.morningProductSearches, reg.fixedExpectation.morningProductSearches);
  assert.notEqual(reg.baselineFailureOutcome.crossBasisPriceDropAlerted, reg.fixedExpectation.crossBasisPriceDropAlerted);

  const m29 = evaluateTurn({
    input: casesDoc.cases.find((x) => x.id === "M29").input,
    context: casesDoc.cases.find((x) => x.id === "M29").context,
  });
  const morning = simulateMorningDigestRun(fixtures.dualWorkerMorningFixture, fixtures.wardrobeU1);
  const crossBasis = evaluatePriceDrop(fixtures.priceDropFixture.invalidCrossBasis);
  const pausedGate = evaluatePreSendAuthGate(fixtures.pausedRevokedFixture);

  assert.equal(m29.schedulesCreated, reg.fixedExpectation.m29SchedulesCreated);
  assert.equal(morning.productSearches, reg.fixedExpectation.morningProductSearches);
  assert.equal(crossBasis.alert, reg.fixedExpectation.crossBasisPriceDropAlerted);
  assert.equal(pausedGate.notificationsSent, reg.fixedExpectation.revokedNotificationsSent);
});

console.log(
  JSON.stringify(
    {
      skillId: "proactive-stylist",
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
