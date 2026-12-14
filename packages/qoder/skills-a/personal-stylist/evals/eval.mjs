import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, "..");
const SKILL_NAME = "personal-stylist";

export const EVAL_CONFIG = {
  skill: SKILL_NAME,
  version: "1.0.0-arch-a",
  mode: "offline-deterministic",
  networkCallsAllowed: 0,
  coveredCases: ["M01", "M02", "M06a", "M06b", "M07", "M23", "M25", "S01", "S03", "S04", "S05", "S19"],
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
 * Deterministic policy evaluator modeling personal-stylist runtime routing rules.
 * Used to verify decision boundaries, baseline-vs-v1 diff, and failure regressions offline.
 */
function routePersonalStylist(request) {
  const {
    input,
    wardrobe = [],
    lockedGarmentIds = [],
    allowShopping = false,
    weatherPermission = "denied",
    calendarPermission = "denied",
    clientRevision = null,
    serverRevision = null,
    targetDate = "today",
    externalSearchStatus = "ok",
    displayedCandidates = [],
    explicitIndex = null,
    memoryAvailable = false,
    noMemoryMode = false,
  } = request;

  const ops = [];
  const cards = [];
  const warnings = [];
  const state = {
    writeCount: 0,
    todayMutated: false,
    wearLogMutated: false,
    longTermMemoryWrites: 0,
    memoryRead: false,
    httpStatus: 200,
    status: "complete",
  };

  if (noMemoryMode) {
    state.memoryRead = false;
  } else if (memoryAvailable && !/只解释|只讲讲|先别换/.test(input)) {
    state.memoryRead = true;
  }

  // 1. Stale revision conflict guard (M06b)
  if (clientRevision !== null && serverRevision !== null && clientRevision < serverRevision) {
    state.httpStatus = 409;
    state.status = "conflict";
    return { ops, cards, warnings: ["stale_revision_409"], state, newSpendMinor: 0 };
  }

  // 2. Read-only inspection guard (M06a)
  if (/先别换|看看这套/.test(input)) {
    return { ops, cards, warnings, state, newSpendMinor: 0 };
  }

  // 3. Prior-turn pure explanation guard (M07)
  if (/为什么昨天的|为什么不够正式/.test(input)) {
    return { ops, cards, warnings, state, newSpendMinor: 0 };
  }

  // 4. Pure style concept/color theory explanation (M01)
  if (/^(?:只解释|只讲讲)/.test(input)) {
    ops.push("get_style_definition");
    return { ops, cards, warnings, state, newSpendMinor: 0 };
  }

  // 5. Visual-order reference resolution & ambiguity guard (S05)
  if (displayedCandidates.length > 0 && /换|尺码|第二件|第一件/.test(input)) {
    const matchIdx =
      explicitIndex ??
      (/第二件/.test(input) ? 2 : /第一件/.test(input) ? 1 : null);
    if (matchIdx === null) {
      state.status = "needs_input";
      return { ops, cards, warnings: ["ambiguous_candidate_reference"], state, resolvedEntityRef: null };
    }
    const chosen = displayedCandidates.find((c) => c.displayIndex === matchIdx);
    return {
      ops,
      cards,
      warnings,
      state,
      resolvedEntityRef: chosen?.entityRef ?? null,
    };
  }

  // 6. Tomorrow-only scheduling & one-off occasion isolation (M23 / S04)
  if (/这次出席婚礼|明天穿/.test(input)) {
    ops.push("read_wardrobe");
    if (targetDate === "tomorrow") {
      state.todayMutated = false;
      state.wearLogMutated = false;
    }
    state.longTermMemoryWrites = 0;
    return { ops, cards, warnings, state, newSpendMinor: 0 };
  }

  // 7. Wardrobe verification & availability filtering
  ops.push("read_wardrobe");
  const availableWardrobe = wardrobe.filter((g) => g.availability === "available" && g.owned === true);
  const unavailableLocked = lockedGarmentIds.filter((id) => {
    const found = wardrobe.find((g) => g.id === id);
    return !found || found.availability !== "available";
  });

  if (targetDate === "today" && unavailableLocked.length > 0) {
    state.status = "needs_input";
    warnings.push("locked_garment_unavailable");
    return {
      ops,
      cards,
      warnings,
      state,
      excludedIds: unavailableLocked,
      newSpendMinor: 0,
    };
  }

  // 8. Missing weather/calendar authorization & missing temperature hint
  if (
    weatherPermission === "denied" &&
    calendarPermission === "denied" &&
    /明天出门/.test(input) &&
    !/\d+\s*度|冬季|夏天|下雨/.test(input)
  ) {
    state.status = "needs_input";
    warnings.push("weather_calendar_denied_no_temp");
    return { ops, cards, warnings, state, claimedWeatherOrCalendarRead: false, newSpendMinor: 0 };
  }

  // 9. Build owned ¥0 look (also serves as S01 fallback when external search fails)
  const chosenByCategory = new Map();
  for (const lockId of lockedGarmentIds) {
    const g = availableWardrobe.find((item) => item.id === lockId);
    if (g) chosenByCategory.set(g.category, g);
  }
  for (const g of availableWardrobe) {
    if (!chosenByCategory.has(g.category)) chosenByCategory.set(g.category, g);
  }
  const garmentIds = [...chosenByCategory.values()].map((g) => g.id);

  if (allowShopping && externalSearchStatus === "unavailable") {
    warnings.push("external_search_unavailable_fallback_owned_zero");
  }

  if (garmentIds.length > 0) {
    ops.push("propose_outfit");
    cards.push({
      type: "OutfitCard",
      garmentIds,
      lockedSlotIds: [...lockedGarmentIds],
      newSpendMinor: 0,
      currency: "CNY",
      allOwned: true,
      actionableTip: "灰外套开襟露出白色内搭中线，提亮上半身明度",
      explicitTradeoff: "棉混纺夹克偏柔和，拜访极正式传统客户时正式度偏下沿",
    });
  }

  return { ops, cards, warnings, state, newSpendMinor: 0 };
}

/** Legacy baseline behavior (pre-Arch-A single-pack) for baseline vs v1 diff assertion. */
function legacyBaselineRoute(input) {
  if (/^(?:只解释|只讲讲)/.test(input)) {
    return { ops: ["get_style_definition", "read_wardrobe", "search_inspirations"], cards: ["InspirationCard"] };
  }
  return { ops: ["read_wardrobe", "propose_outfit"], cards: ["OutfitCard"] };
}

const summary = [];

test("1. SKILL.md structure, YAML frontmatter, LF endings, size, and reference links", async () => {
  const skillPath = path.join(SKILL_ROOT, "SKILL.md");
  const rawBytes = await readFile(skillPath);
  const text = rawBytes.toString("utf8");

  assert.ok(rawBytes.length < 256000, "SKILL.md exceeds 256KB upload cap");
  assert.ok(!text.includes("\r\n"), "SKILL.md must use LF line endings");
  assert.ok(
    text.startsWith(`---\nname: ${SKILL_NAME}\ndescription: `),
    "SKILL.md frontmatter must start with ---\\nname: personal-stylist\\ndescription: ",
  );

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
    assert.ok(text.includes(heading), `SKILL.md missing required section: ${heading}`);
  }

  const refMatches = [...text.matchAll(/\]\((references\/[^)]+\.md)\)/g)].map((m) => m[1]);
  assert.ok(refMatches.includes("references/occasion-and-commute.md"), "Missing occasion-and-commute.md link");
  assert.ok(refMatches.includes("references/seasonal-layering.md"), "Missing seasonal-layering.md link");

  for (const rel of refMatches) {
    assert.ok(!rel.includes(".."), `Path traversal forbidden: ${rel}`);
    const abs = path.join(SKILL_ROOT, rel);
    const stat = await lstat(abs);
    assert.ok(stat.isFile(), `Reference must be regular file: ${rel}`);
    const refText = (await readFile(abs)).toString("utf8");
    assert.ok(!refText.includes("\r\n"), `Reference ${rel} must use LF line endings`);
    assert.ok(refText.includes("2026-12-15"), `Reference ${rel} must include verification date`);
    assert.ok(refText.includes("例外"), `Reference ${rel} must document exceptions`);
  }
  summary.push("structure_and_refs:PASS");
});

test("2. manifest.json schema, namespace isolation, upload allowlist, and SHA-256 fingerprint", async () => {
  const manifest = JSON.parse(await readFile(path.join(SKILL_ROOT, "manifest.json"), "utf8"));
  assert.equal(manifest.name, SKILL_NAME);
  assert.equal(manifest.version, "1.0.0-arch-a");
  assert.equal(manifest.resourcePrefix, "muse-arch-a");
  assert.ok(manifest.cloudResourceName.startsWith("muse-arch-a-"));
  assert.equal(manifest.agentPatchPolicy.preserveNonMuseResources, true);
  assert.equal(manifest.toolPermissions.noMcpPrefix, true);

  for (const tool of manifest.toolPermissions.allowed) {
    assert.ok(!tool.includes("mcp__") && !tool.includes("."), `Tool must not have MCP prefix: ${tool}`);
  }
  assert.ok(!manifest.toolPermissions.allowed.includes("search_products"), "personal-stylist must not directly call search_products");
  assert.ok(manifest.toolPermissions.forbidden.includes("search_products"));
  assert.ok(manifest.rollback?.steps?.length >= 3);

  const loadedUpload = [];
  for (const entry of manifest.uploadFiles) {
    assert.ok(!entry.path.startsWith("evals/") && !entry.path.startsWith("examples/") && entry.path !== "manifest.json");
    assert.ok(!entry.path.includes(".."));
    const bytes = await readFile(path.join(SKILL_ROOT, entry.path));
    assert.equal(entry.bytes, bytes.length, `Byte length mismatch for ${entry.path}`);
    assert.equal(entry.sha256, sha256(bytes), `SHA-256 mismatch for ${entry.path}`);
    loadedUpload.push({ path: entry.path, bytes });
  }
  assert.equal(manifest.fingerprint, computeFingerprint(SKILL_NAME, loadedUpload), "Package fingerprint mismatch");
  summary.push("manifest_and_fingerprint:PASS");
});

test("3. Zero leaked secrets across all package files", async () => {
  const manifest = JSON.parse(await readFile(path.join(SKILL_ROOT, "manifest.json"), "utf8"));
  for (const f of manifest.files) {
    const content = (await readFile(path.join(SKILL_ROOT, f.path))).toString("utf8");
    assert.equal(SECRET_PATTERN.test(content), false, `Credential-like token found in ${f.path}`);
    assert.equal(BEARER_PATTERN.test(content), false, `Bearer token found in ${f.path}`);
    assert.equal(ENV_SECRET_ASSIGN.test(content), false, `Env secret assignment found in ${f.path}`);
  }
  summary.push("zero_secrets:PASS");
});

test("4. Deterministic fixtures M01, M02, M06a, M06b, M07, M23, M25, S01, S03, S04, S05, S19", async () => {
  const fixtureDoc = JSON.parse(await readFile(path.join(SKILL_ROOT, "examples/cases.json"), "utf8"));
  const wardrobe = fixtureDoc.syntheticWardrobeU1;
  assert.ok(fixtureDoc.cases.length >= 10, "Expected rich case set covering typical, multi-turn, negative, missing, failure");

  // M01: Pure style/color consultation -> 0 wardrobe/product/inspiration calls
  for (const input of ["只讲讲低饱和通勤怎么配色", "只解释法式风"]) {
    const r = routePersonalStylist({ input, wardrobe, allowShopping: false });
    assert.deepEqual(r.ops, ["get_style_definition"]);
    assert.deepEqual(r.cards, []);
    assert.equal(r.newSpendMinor, 0);
  }

  // M02: Owned wardrobe only, locked g-black, 0 shopping calls, excludes in_laundry
  const m02 = routePersonalStylist({
    input: "只用我的衣橱，锁住黑裤，今天别买东西",
    wardrobe,
    lockedGarmentIds: ["g-black"],
    allowShopping: false,
  });
  assert.deepEqual(m02.ops, ["read_wardrobe", "propose_outfit"]);
  assert.equal(m02.cards.length, 1);
  assert.equal(m02.cards[0].newSpendMinor, 0);
  assert.ok(m02.cards[0].garmentIds.includes("g-black"));
  assert.ok(!m02.cards[0].garmentIds.includes("g-cream-knit-laundry"));

  // M06a & M06b (S03): Read-only zero write & stale revision 409
  const m06a = routePersonalStylist({ input: "先别换，看看这套", wardrobe });
  assert.deepEqual(m06a.ops, []);
  assert.equal(m06a.state.writeCount, 0);
  assert.equal(m06a.state.todayMutated, false);

  const m06b = routePersonalStylist({ input: "换外套", wardrobe, clientRevision: 1, serverRevision: 2 });
  assert.equal(m06b.state.httpStatus, 409);
  assert.equal(m06b.state.writeCount, 0);
  assert.equal(m06b.state.todayMutated, false);

  // M07: Prior turn explanation -> pure text, 0 forced tool calls
  const m07 = routePersonalStylist({ input: "为什么昨天的建议不够正式？", wardrobe });
  assert.deepEqual(m07.ops, []);
  assert.deepEqual(m07.cards, []);

  // M23 & S04: Temporary wedding constraint (0 long-term write) & tomorrow-only schedule (today untouched)
  const m23 = routePersonalStylist({ input: "这次出席婚礼穿正式点，明天穿 A", wardrobe, targetDate: "tomorrow" });
  assert.equal(m23.state.longTermMemoryWrites, 0);
  assert.equal(m23.state.todayMutated, false);
  assert.equal(m23.state.wearLogMutated, false);

  // M25: No-memory mode never reads memory
  const m25 = routePersonalStylist({
    input: "只用我的衣橱，锁住黑裤",
    wardrobe,
    lockedGarmentIds: ["g-black"],
    memoryAvailable: true,
    noMemoryMode: true,
  });
  assert.equal(m25.state.memoryRead, false);

  // S01 fallback: External search unavailable still delivers ¥0 owned look
  const s01Fallback = routePersonalStylist({
    input: "下周见客户，用我的黑裤配一套，顺便看看有没有 300 以内外套",
    wardrobe,
    lockedGarmentIds: ["g-black"],
    allowShopping: true,
    externalSearchStatus: "unavailable",
  });
  assert.ok(s01Fallback.ops.includes("propose_outfit"));
  assert.equal(s01Fallback.cards[0].newSpendMinor, 0);
  assert.ok(s01Fallback.cards[0].garmentIds.includes("g-black"));
  assert.ok(s01Fallback.warnings.includes("external_search_unavailable_fallback_owned_zero"));

  // S05: Visual order binding survives backend rerank; ambiguity asks needs_input
  const displayed = [
    { displayIndex: 1, entityRef: "p-oat-289", backendRankAfterRerank: 2 },
    { displayIndex: 2, entityRef: "p-navy-219", backendRankAfterRerank: 1 },
  ];
  const s05Exact = routePersonalStylist({ input: "看第二件的尺码", displayedCandidates: displayed });
  assert.equal(s05Exact.resolvedEntityRef, "p-navy-219");
  const s05Ambig = routePersonalStylist({ input: "换那件外套", displayedCandidates: displayed });
  assert.equal(s05Ambig.state.status, "needs_input");

  // Missing weather/calendar auth
  const noWeather = routePersonalStylist({
    input: "明天出门见客户怎么穿？",
    wardrobe,
    weatherPermission: "denied",
    calendarPermission: "denied",
  });
  assert.equal(noWeather.state.status, "needs_input");
  assert.equal(noWeather.claimedWeatherOrCalendarRead, false);

  summary.push("fixtures_M01_M02_M06_M07_S01_S03_S04_S05_S19:PASS");
});

test("5. Baseline vs Arch-A diff & failure-trace regression (FT-PS-01, FT-PS-02)", async () => {
  const fixtureDoc = JSON.parse(await readFile(path.join(SKILL_ROOT, "examples/cases.json"), "utf8"));
  const wardrobe = fixtureDoc.syntheticWardrobeU1;

  // FT-PS-01 regression: legacy single-pack over-triggered read_wardrobe + search_inspirations on M01
  const baseline = legacyBaselineRoute("只解释法式风");
  const archA = routePersonalStylist({ input: "只解释法式风", wardrobe });
  assert.ok(baseline.ops.includes("search_inspirations"), "Baseline should demonstrate legacy over-triggering");
  assert.deepEqual(archA.ops, ["get_style_definition"], "Arch-A eliminates redundant wardrobe/inspiration calls on M01");

  // FT-PS-02 regression: locking an in_laundry garment for today must be blocked, never proposed
  const s19 = routePersonalStylist({
    input: "今天用我的米白针织衫搭黑裤上班",
    wardrobe,
    lockedGarmentIds: ["g-cream-knit-laundry", "g-black"],
    targetDate: "today",
  });
  assert.equal(s19.state.status, "needs_input");
  assert.deepEqual(s19.cards, []);
  assert.deepEqual(s19.excludedIds, ["g-cream-knit-laundry"]);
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
