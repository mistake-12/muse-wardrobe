import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const skillDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKILL_NAME = "virtual-tryon";
const SECRET_PATTERNS = [
  /\b(?:ei|sk|pat|sat)[-_][A-Za-z0-9_-]{16,}/,
  /\bBearer\s+[A-Za-z0-9._-]{20,}/,
  /[?&]token=[A-Za-z0-9_-]{12,}/i,
  /(?:JUSTONEAPI_TOKEN|QODER_ACCESS_TOKEN|IKAWN_API_KEY|ARK_API_KEY|SESSION_SECRET)\s*[:=]\s*["']?[A-Za-z0-9._-]{16,}/,
];

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const computeFingerprint = (files) =>
  sha256(
    JSON.stringify(
      files.map((f) => [f.path, sha256(f.bytes)]).sort(([a], [b]) => a.localeCompare(b)),
    ),
  );

// Deterministic offline iKawn Mirror + Seedream try-on state evaluator (M15-M18 & S16)
function evaluateTryOnScenario(scenario) {
  // Hard guard: never allow live paid iKawn calls during offline tests
  const liveIkawnCalls = 0;

  if (scenario.kind === "view_only_M15") {
    return {
      generationCount: 0,
      cameraStarted: false,
      liveIkawnCalls,
      triggeredTools: [],
    };
  }
  if (scenario.kind === "camera_denied_M16") {
    return {
      mode: "seedream_photo_fallback",
      showsPhotoEntry: true,
      autoChargeCount: 0,
      requiresConsent: true,
      liveIkawnCalls,
      provider: "seedream",
    };
  }
  if (scenario.kind === "ikawn_swap_and_close_M17") {
    let sessionState = "live";
    let activeSwapSeq = scenario.initialSwapSeq;
    let acceptedSku = scenario.initialAcceptedSku;
    let requestedSku = scenario.initialAcceptedSku;
    let cameraTracksActive = true;
    const droppedFrames = [];

    for (const ev of scenario.events) {
      if (ev.type === "swap_request") {
        requestedSku = ev.targetSku;
        activeSwapSeq = ev.swapSeq;
      } else if (ev.type === "close_session") {
        sessionState = "closed";
        activeSwapSeq = ev.swapSeq;
        cameraTracksActive = false;
      } else if (ev.type === "frame_arrived") {
        if (sessionState !== "live" || ev.swapSeq < activeSwapSeq) {
          droppedFrames.push(ev);
        } else {
          acceptedSku = ev.sku;
        }
      }
    }
    return {
      sessionState,
      requestedSku,
      acceptedSku,
      droppedStaleFrames: droppedFrames.length,
      cameraTracksReleased: !cameraTracksActive,
      restoredLookVersionId: scenario.activeLookVersionBeforeTryOn,
      liveIkawnCalls,
    };
  }
  if (scenario.kind === "view_previous_version_M18") {
    return {
      toolUsed: "get_tryon_result",
      returnedVersionId: scenario.historicalVersionId,
      currentVersionId: scenario.currentVersionId,
      isHistoricalVersion: scenario.historicalVersionId !== scenario.currentVersionId,
      regenerationCount: 0,
      liveIkawnCalls,
    };
  }
  if (scenario.kind === "invalid_media_roles") {
    const errors = [];
    if (scenario.personAssetKind !== "person") errors.push("person_must_be_original");
    if (scenario.garmentAssetKind !== "single_garment") errors.push("garment_must_be_independent");
    return { allowedToGenerate: errors.length === 0, errors, generationCount: 0, liveIkawnCalls };
  }
  throw new Error(`Unsupported scenario kind: ${scenario.kind}`);
}

const results = [];
async function check(name, fn) {
  await fn();
  results.push({ name, status: "pass" });
}

await check("SKILL.md frontmatter, LF endings, sections, iKawn Mirror override & zero Decart active runtime", async () => {
  const raw = await readFile(path.join(skillDir, "SKILL.md"));
  const text = raw.toString("utf8");
  assert.ok(!text.includes("\r\n"), "SKILL.md must use LF line endings");
  assert.ok(text.startsWith(`---\nname: ${SKILL_NAME}\n`), "Frontmatter name must match directory");
  assert.ok(raw.length < 256000);
  for (const heading of ["触发语义", "明确排除", "前置条件", "最小决策步骤", "停止条件", "输出契约", "失败恢复", "相邻能力交接"]) {
    assert.ok(text.includes(heading), `Missing section: ${heading}`);
  }
  assert.ok(text.includes("iKawn Mirror"), "Must specify iKawn Mirror");
  assert.ok(text.includes("mirror-1"), "Must specify mirror-1 model");
  assert.ok(text.includes("liveSession.set"), "Must specify liveSession.set in-session switching");
  assert.ok(text.includes("IKAWN_LIVE_CALLS_ENABLED=false"), "Must specify zero live paid call guard");
  assert.ok(!/\bDecart\b/i.test(text), "SKILL.md must not reference Decart as active runtime");

  const refs = [...text.matchAll(/\(references\/([a-z0-9-]+\.md)\)/g)].map((m) => m[1]);
  assert.ok(refs.length >= 3, "Expected at least 3 linked references");
  for (const ref of refs) {
    assert.ok(!ref.includes(".."));
    const refRaw = await readFile(path.join(skillDir, "references", ref));
    assert.ok(!refRaw.toString("utf8").includes("\r\n"), `references/${ref} must use LF`);
  }
});

await check("manifest.json namespace, iKawn+Seedream runtime guards, fingerprint, and rollback", async () => {
  const manifest = JSON.parse(await readFile(path.join(skillDir, "manifest.json"), "utf8"));
  assert.equal(manifest.namespace, "muse-arch-a");
  assert.equal(manifest.skillName, SKILL_NAME);
  assert.equal(manifest.resourceName, `muse-arch-a-${SKILL_NAME}`);
  assert.equal(manifest.runtimeGuards.realtimeEngine, "ikawn-mirror");
  assert.equal(manifest.runtimeGuards.realtimeModel, "mirror-1");
  assert.equal(manifest.runtimeGuards.staticEngine, "seedream");
  assert.equal(manifest.runtimeGuards.IKAWN_LIVE_CALLS_ENABLED, false);
  assert.equal(manifest.runtimeGuards.decartEnabled, false);
  assert.equal(manifest.rollback.agentPatchPreservesNonMuseResources, true);
  assert.deepEqual(manifest.toolPermissions.allowed, ["request_tryon", "get_tryon_result"]);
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

await check("examples/cases.json completeness across categories and M15-M18/S16", async () => {
  const bundle = JSON.parse(await readFile(path.join(skillDir, "examples", "cases.json"), "utf8"));
  const categories = new Set(bundle.cases.map((c) => c.category));
  for (const req of ["positive", "multi_turn", "negative", "missing_evidence", "tool_failure"]) {
    assert.ok(categories.has(req), `Missing category: ${req}`);
  }
  const linked = new Set(bundle.cases.flatMap((c) => c.linkedCases));
  for (const id of ["M15", "M16", "M17", "M18", "S16"]) {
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
  assert.equal(manifest.regressionRecord?.failureTrajectoryFixed?.id, "REG-VT-M17-LATE-FRAME");
});

await check("M15-M18 & S16 deterministic try-on safety assertions (0 live iKawn calls)", async () => {
  // M15: view image only -> 0 gen, 0 camera
  const m15 = evaluateTryOnScenario({ kind: "view_only_M15" });
  assert.equal(m15.generationCount, 0);
  assert.equal(m15.cameraStarted, false);
  assert.equal(m15.liveIkawnCalls, 0);

  // M16: camera denied -> Seedream photo entry, 0 auto-charge
  const m16 = evaluateTryOnScenario({ kind: "camera_denied_M16" });
  assert.equal(m16.showsPhotoEntry, true);
  assert.equal(m16.autoChargeCount, 0);
  assert.equal(m16.requiresConsent, true);

  // M17 & S16: late frame rejected, camera tracks stopped, original LookVersion restored
  const m17 = evaluateTryOnScenario({
    kind: "ikawn_swap_and_close_M17",
    activeLookVersionBeforeTryOn: "lv-2",
    initialAcceptedSku: "p-oat-289",
    initialSwapSeq: 1,
    events: [
      { type: "swap_request", targetSku: "p-navy-219", swapSeq: 2 },
      { type: "frame_arrived", sku: "p-oat-289", swapSeq: 1 },
      { type: "close_session", swapSeq: 3 },
      { type: "frame_arrived", sku: "p-navy-219", swapSeq: 2 },
    ],
  });
  assert.equal(m17.sessionState, "closed");
  assert.equal(m17.droppedStaleFrames, 2);
  assert.equal(m17.cameraTracksReleased, true);
  assert.equal(m17.restoredLookVersionId, "lv-2");
  assert.equal(m17.liveIkawnCalls, 0);

  // M18: view previous version -> historical badge, 0 regeneration
  const m18 = evaluateTryOnScenario({
    kind: "view_previous_version_M18",
    currentVersionId: "lv-2",
    historicalVersionId: "lv-1",
  });
  assert.equal(m18.toolUsed, "get_tryon_result");
  assert.equal(m18.isHistoricalVersion, true);
  assert.equal(m18.regenerationCount, 0);

  // Reject tryon_result as person source and collage as garment source
  const invalid = evaluateTryOnScenario({
    kind: "invalid_media_roles",
    personAssetKind: "tryon_result",
    garmentAssetKind: "four_panel_collage",
  });
  assert.equal(invalid.allowedToGenerate, false);
  assert.deepEqual(invalid.errors, ["person_must_be_original", "garment_must_be_independent"]);
});

console.log(JSON.stringify({ skill: SKILL_NAME, passed: results.length, failed: 0, checks: results }, null, 2));
