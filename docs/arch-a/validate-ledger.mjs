#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const EXPECTED_CAPABILITY_IDS = Array.from({ length: 24 }, (_, i) =>
  `A${String(i).padStart(2, '0')}`
);

const EXPECTED_M_IDS = [
  'M01', 'M02', 'M03', 'M04', 'M05',
  'M06a', 'M06b',
  'M07', 'M08', 'M09', 'M10', 'M11', 'M12', 'M13', 'M14', 'M15', 'M16',
  'M17', 'M18', 'M19', 'M20', 'M21', 'M22', 'M23', 'M24', 'M25', 'M26',
  'M27', 'M28', 'M29', 'M30', 'M31', 'M32', 'M33', 'M34', 'M35', 'M36',
];

const EXPECTED_S_IDS = Array.from({ length: 21 }, (_, i) =>
  `S${String(i + 1).padStart(2, '0')}`
);

const EXPECTED_SKILLS = [
  'personal-stylist',
  'outfit-composition',
  'shopping-advisor',
  'fashion-discovery',
  'trend-research',
  'virtual-tryon',
  'size-consultant',
  'style-intelligence',
  'proactive-stylist',
];

const EXPECTED_CARDS = [
  'OutfitCard',
  'ProductCard',
  'InspirationCard',
  'ComparisonCard',
  'TryOnCard',
  'SizeCard',
  'WeatherCard',
  'CalendarCard',
  'ReportCard',
  'MemoryCard',
  'TaskCard',
];

const ALLOWED_STATUSES = new Set([
  '待建设',
  '契约就绪',
  '实现中',
  '替身通过',
  '真实联调通过',
  '独立验收通过',
  '阻塞',
]);

const PASSED_OR_READY_STATUSES = new Set([
  '契约就绪',
  '替身通过',
  '真实联调通过',
  '独立验收通过',
]);

const REQUIRED_CAP_FIELDS = [
  'id',
  'requirement',
  'ownerRoles',
  'skills',
  'toolsOrAppOps',
  'dataModels',
  'dynamicCards',
  'dependencies',
  'testCasesM',
  'acceptanceS',
  'status',
  'assignee',
  'branch',
  'commit',
  'evidencePaths',
  'blocker',
  'nextStep',
];

export function validateLedgerObject(ledger, { baseDir = __dirname, checkDiskFiles = true } = {}) {
  const errors = [];

  if (!ledger || typeof ledger !== 'object') {
    return ['Ledger root must be a JSON object.'];
  }

  // 1. Validate Registries
  const roleSet = new Set((ledger.registries?.roles ?? []).map((r) => r.id));
  const skillEntries = ledger.registries?.skills ?? [];
  const skillSet = new Set(skillEntries.map((s) => s.id));
  const cardSet = new Set(ledger.registries?.dynamicCards ?? []);
  const toolSet = new Set([
    ...(ledger.registries?.toolsAndAppOps?.customTools ?? []),
    ...(ledger.registries?.toolsAndAppOps?.controlledAppOps ?? []),
  ]);

  for (const expectedSkill of EXPECTED_SKILLS) {
    if (!skillSet.has(expectedSkill)) {
      errors.push(`Missing canonical logical skill in registries.skills: ${expectedSkill}`);
    }
  }
  if (skillEntries.length !== EXPECTED_SKILLS.length) {
    errors.push(`Expected exactly ${EXPECTED_SKILLS.length} registered skills, got ${skillEntries.length}`);
  }

  for (const expectedCard of EXPECTED_CARDS) {
    if (!cardSet.has(expectedCard)) {
      errors.push(`Missing canonical dynamic card in registries.dynamicCards: ${expectedCard}`);
    }
  }
  if ((ledger.registries?.dynamicCards ?? []).length !== EXPECTED_CARDS.length) {
    errors.push(`Expected exactly ${EXPECTED_CARDS.length} dynamic cards, got ${(ledger.registries?.dynamicCards ?? []).length}`);
  }

  // Check product overrides
  if (ledger.productOverrides?.realtimeTryOnProvider?.provider !== 'ikawn-mirror') {
    errors.push('Product override violation: realtimeTryOnProvider.provider must be "ikawn-mirror".');
  }
  if (ledger.productOverrides?.realtimeTryOnProvider?.liveCallsEnabledInDevAndTest !== false) {
    errors.push('Product override violation: liveCallsEnabledInDevAndTest must be false.');
  }
  if (ledger.productOverrides?.commerceAndCommunityProvider?.provider !== 'justoneapi') {
    errors.push('Product override violation: commerceAndCommunityProvider.provider must be "justoneapi".');
  }

  // Helper for duplicate & exact-set check
  function checkExactIdSet(items, expectedIds, label) {
    if (!Array.isArray(items)) {
      errors.push(`${label} must be an array.`);
      return new Map();
    }
    const map = new Map();
    for (const item of items) {
      if (!item?.id || typeof item.id !== 'string') {
        errors.push(`${label} contains an entry without a valid string id.`);
        continue;
      }
      if (map.has(item.id)) {
        errors.push(`Duplicate ID in ${label}: ${item.id}`);
      }
      map.set(item.id, item);
    }
    for (const exp of expectedIds) {
      if (!map.has(exp)) {
        errors.push(`Missing required ID in ${label}: ${exp}`);
      }
    }
    for (const actual of map.keys()) {
      if (!expectedIds.includes(actual)) {
        errors.push(`Unexpected or unsplit ID in ${label}: ${actual}`);
      }
    }
    return map;
  }

  const capMap = checkExactIdSet(ledger.capabilities, EXPECTED_CAPABILITY_IDS, 'capabilities');
  const mMap = checkExactIdSet(ledger.testCasesM, EXPECTED_M_IDS, 'testCasesM');
  const sMap = checkExactIdSet(ledger.acceptanceS, EXPECTED_S_IDS, 'acceptanceS');

  // Verify repo root resolution (supports running inside docs/arch-a or scratch/ux-stage)
  const repoRootCandidate = path.resolve(baseDir, '..', '..');
  const isInsideRepo = path.basename(baseDir) === 'arch-a' && path.basename(path.dirname(baseDir)) === 'docs';
  const resolveDocOrRepoPath = (relPath) => {
    if (isInsideRepo) {
      return path.resolve(repoRootCandidate, relPath);
    }
    // In staging folder, strip leading "docs/arch-a/" if present
    const stripped = relPath.replace(/^docs[\\/]+arch-a[\\/]+/, '');
    return path.resolve(baseDir, stripped);
  };

  if (checkDiskFiles) {
    for (const skill of skillEntries) {
      const target = resolveDocOrRepoPath(skill.specPath);
      if (!fs.existsSync(target)) {
        errors.push(`Skill specification file missing on disk for ${skill.id}: ${target}`);
      }
    }
  }

  // 2. Validate each capability A00-A23
  const referencedMFromCaps = new Set();
  const referencedSFromCaps = new Set();

  for (const [id, cap] of capMap.entries()) {
    for (const field of REQUIRED_CAP_FIELDS) {
      if (!(field in cap)) {
        errors.push(`Capability ${id} is missing required field "${field}".`);
      }
    }

    if (typeof cap.requirement !== 'string' || cap.requirement.trim().length < 10) {
      errors.push(`Capability ${id} must have a non-trivial requirement description.`);
    }

    if (!Array.isArray(cap.ownerRoles) || cap.ownerRoles.length === 0) {
      errors.push(`Capability ${id} must have at least one ownerRole.`);
    } else {
      for (const r of cap.ownerRoles) {
        if (!roleSet.has(r)) errors.push(`Capability ${id} references unknown ownerRole "${r}".`);
      }
    }

    if (!Array.isArray(cap.skills)) {
      errors.push(`Capability ${id}.skills must be an array.`);
    } else {
      if (id !== 'A00' && cap.skills.length === 0) {
        errors.push(`Capability ${id} must reference at least one domain skill.`);
      }
      for (const sk of cap.skills) {
        if (!skillSet.has(sk)) errors.push(`Capability ${id} references unknown skill "${sk}".`);
      }
    }

    if (!Array.isArray(cap.toolsOrAppOps) || cap.toolsOrAppOps.length === 0) {
      errors.push(`Capability ${id} must declare at least one tool or controlled app operation.`);
    } else {
      for (const op of cap.toolsOrAppOps) {
        if (!toolSet.has(op)) errors.push(`Capability ${id} references unregistered tool/appOp "${op}".`);
      }
    }

    if (!Array.isArray(cap.dataModels) || cap.dataModels.length === 0) {
      errors.push(`Capability ${id} must declare at least one dataModel.`);
    }

    if (!Array.isArray(cap.dynamicCards)) {
      errors.push(`Capability ${id}.dynamicCards must be an array.`);
    } else {
      for (const card of cap.dynamicCards) {
        if (!cardSet.has(card)) errors.push(`Capability ${id} references unknown dynamicCard "${card}".`);
      }
    }

    if (!Array.isArray(cap.dependencies)) {
      errors.push(`Capability ${id}.dependencies must be an array.`);
    } else {
      const seenDeps = new Set();
      for (const dep of cap.dependencies) {
        if (seenDeps.has(dep)) errors.push(`Capability ${id} has duplicate dependency "${dep}".`);
        seenDeps.add(dep);
        if (!capMap.has(dep)) errors.push(`Capability ${id} depends on unknown capability "${dep}".`);
        if (dep === id) errors.push(`Capability ${id} cannot depend on itself.`);
      }
    }

    if (!Array.isArray(cap.testCasesM)) {
      errors.push(`Capability ${id}.testCasesM must be an array.`);
    } else {
      for (const mId of cap.testCasesM) {
        if (!mMap.has(mId)) errors.push(`Capability ${id} references unknown M-case "${mId}".`);
        referencedMFromCaps.add(mId);
      }
    }

    if (!Array.isArray(cap.acceptanceS) || cap.acceptanceS.length === 0) {
      errors.push(`Capability ${id} must map to at least one S acceptance scenario.`);
    } else {
      for (const sId of cap.acceptanceS) {
        if (!sMap.has(sId)) errors.push(`Capability ${id} references unknown S-scenario "${sId}".`);
        referencedSFromCaps.add(sId);
      }
    }

    if (!ALLOWED_STATUSES.has(cap.status)) {
      errors.push(`Capability ${id} has invalid status "${cap.status}".`);
    }

    if (typeof cap.assignee !== 'string' || cap.assignee.trim().length === 0) {
      errors.push(`Capability ${id} must have a non-empty assignee / queue owner.`);
    }

    if (typeof cap.nextStep !== 'string' || cap.nextStep.trim().length === 0) {
      errors.push(`Capability ${id} must have a non-empty nextStep.`);
    }

    if (!Array.isArray(cap.evidencePaths)) {
      errors.push(`Capability ${id}.evidencePaths must be an array.`);
    } else if (PASSED_OR_READY_STATUSES.has(cap.status)) {
      if (cap.evidencePaths.length === 0) {
        errors.push(`Capability ${id} is marked "${cap.status}" without non-empty evidencePaths.`);
      }
      if (!cap.commit || typeof cap.commit !== 'string' || !cap.commit.trim()) {
        errors.push(`Capability ${id} is marked "${cap.status}" without a non-empty commit SHA.`);
      }
      if (checkDiskFiles) {
        for (const ev of cap.evidencePaths) {
          const evAbs = resolveDocOrRepoPath(ev);
          if (!fs.existsSync(evAbs)) {
            errors.push(`Capability ${id} evidence file does not exist on disk: ${evAbs}`);
          }
        }
      }
    }

    if (cap.status === '阻塞' && (!cap.blocker || typeof cap.blocker !== 'string' || !cap.blocker.trim())) {
      errors.push(`Capability ${id} is marked "阻塞" without a blocker reason.`);
    }
  }

  // Specific override checks on A09
  const a09 = capMap.get('A09');
  if (a09 && (!a09.requirement.includes('iKawn Mirror') || !a09.requirement.includes('IKAWN_LIVE_CALLS_ENABLED=false'))) {
    errors.push('Capability A09 requirement must explicitly specify iKawn Mirror and IKAWN_LIVE_CALLS_ENABLED=false.');
  }

  // 3. DAG Cycle Detection across capabilities
  const visitState = new Map(); // 0/undef = unvisited, 1 = visiting, 2 = visited
  const stack = [];
  function dfs(nodeId) {
    visitState.set(nodeId, 1);
    stack.push(nodeId);
    const node = capMap.get(nodeId);
    for (const dep of node?.dependencies ?? []) {
      if (!capMap.has(dep)) continue;
      const st = visitState.get(dep) ?? 0;
      if (st === 1) {
        const idx = stack.indexOf(dep);
        const cyclePath = [...stack.slice(idx), dep].join(' -> ');
        errors.push(`Dependency cycle detected in capabilities DAG: ${cyclePath}`);
      } else if (st === 0) {
        dfs(dep);
      }
    }
    stack.pop();
    visitState.set(nodeId, 2);
  }
  for (const id of capMap.keys()) {
    if ((visitState.get(id) ?? 0) === 0) {
      dfs(id);
    }
  }

  // 4. Validate M01-M36 (M06a / M06b)
  for (const [mId, m] of mMap.entries()) {
    if (!referencedMFromCaps.has(mId)) {
      errors.push(`M-case ${mId} is not referenced by any capability in A00-A23.`);
    }
    if (!roleSet.has(m.ownerRole)) {
      errors.push(`M-case ${mId} has invalid ownerRole "${m.ownerRole}".`);
    }
    if (!Array.isArray(m.capabilities) || m.capabilities.length === 0) {
      errors.push(`M-case ${mId} must map to at least one capability.`);
    } else {
      for (const cId of m.capabilities) {
        if (!capMap.has(cId)) errors.push(`M-case ${mId} maps to unknown capability "${cId}".`);
      }
    }
    for (const card of m.expectedCards ?? []) {
      if (!cardSet.has(card)) errors.push(`M-case ${mId} references unknown expectedCard "${card}".`);
    }
    for (const op of m.expectedOps ?? []) {
      if (!toolSet.has(op)) errors.push(`M-case ${mId} references unregistered expectedOp "${op}".`);
    }
    if (typeof m.testTarget !== 'string' || m.testTarget.trim().length === 0) {
      errors.push(`M-case ${mId} must define an executable testTarget.`);
    }
    if (typeof m.assertions !== 'string' || m.assertions.trim().length < 10) {
      errors.push(`M-case ${mId} must define explicit assertions.`);
    }
    if (!ALLOWED_STATUSES.has(m.status)) {
      errors.push(`M-case ${mId} has invalid status "${m.status}".`);
    }
    if (PASSED_OR_READY_STATUSES.has(m.status) && (!Array.isArray(m.evidencePaths) || m.evidencePaths.length === 0)) {
      errors.push(`M-case ${mId} is marked "${m.status}" without non-empty evidencePaths.`);
    }
  }

  const m06a = mMap.get('M06a');
  const m06b = mMap.get('M06b');
  if (m06a && (!m06a.assertions.includes('零') || m06a.expectedOps.length !== 0)) {
    errors.push('M06a must explicitly enforce zero-write semantics for "先别换".');
  }
  if (m06b && !m06b.assertions.includes('409')) {
    errors.push('M06b must explicitly enforce HTTP 409 Conflict on dual-client stale revision.');
  }

  // 5. Validate S01-S21
  for (const [sId, s] of sMap.entries()) {
    if (!referencedSFromCaps.has(sId)) {
      errors.push(`S-scenario ${sId} is not referenced by any capability in A00-A23.`);
    }
    if (!Array.isArray(s.capabilities) || s.capabilities.length === 0) {
      errors.push(`S-scenario ${sId} must map to at least one capability.`);
    } else {
      for (const cId of s.capabilities) {
        if (!capMap.has(cId)) errors.push(`S-scenario ${sId} maps to unknown capability "${cId}".`);
      }
    }
    for (const mId of s.relatedCasesM ?? []) {
      if (!mMap.has(mId)) errors.push(`S-scenario ${sId} references unknown relatedCasesM "${mId}".`);
    }
    if (typeof s.executableTarget !== 'string' || !s.executableTarget.trim()) {
      errors.push(`S-scenario ${sId} must define an executableTarget.`);
    }
    if (typeof s.manualProcedure !== 'string' || s.manualProcedure.trim().length < 20) {
      errors.push(`S-scenario ${sId} must define an explicit manualProcedure.`);
    }
    if (!ALLOWED_STATUSES.has(s.status)) {
      errors.push(`S-scenario ${sId} has invalid status "${s.status}".`);
    }
    if (PASSED_OR_READY_STATUSES.has(s.status) && (!Array.isArray(s.evidencePaths) || s.evidencePaths.length === 0)) {
      errors.push(`S-scenario ${sId} is marked "${s.status}" without non-empty evidencePaths.`);
    }
  }

  // 6. Validate LEDGER.md parity on disk
  if (checkDiskFiles) {
    const mdPath = path.join(baseDir, 'LEDGER.md');
    if (!fs.existsSync(mdPath)) {
      errors.push(`Human-readable ledger missing: ${mdPath}`);
    } else {
      const mdText = fs.readFileSync(mdPath, 'utf8');
      for (const id of [...EXPECTED_CAPABILITY_IDS, ...EXPECTED_M_IDS, ...EXPECTED_S_IDS]) {
        if (!mdText.includes(`**${id}**`)) {
          errors.push(`LEDGER.md is out of sync: missing table row for ${id}`);
        }
      }
    }
  }

  return errors;
}

function runNegativeSelfTests(validLedger) {
  const failures = [];

  // Negative Test 1: Passing status without evidencePaths must fail
  const cloneNoEvidence = structuredClone(validLedger);
  cloneNoEvidence.capabilities[0].status = '替身通过';
  cloneNoEvidence.capabilities[0].evidencePaths = [];
  if (validateLedgerObject(cloneNoEvidence, { checkDiskFiles: false }).length === 0) {
    failures.push('Self-test failed: validator accepted passed capability without evidencePaths.');
  }

  // Negative Test 2: Dependency cycle must fail
  const cloneCycle = structuredClone(validLedger);
  cloneCycle.capabilities[0].dependencies = ['A05']; // A00 -> A05 -> A04 -> A01 -> A00
  const cycleErrors = validateLedgerObject(cloneCycle, { checkDiskFiles: false });
  if (!cycleErrors.some((e) => e.includes('Dependency cycle detected'))) {
    failures.push('Self-test failed: validator did not detect dependency cycle.');
  }

  // Negative Test 3: Unsplit M06 instead of M06a/M06b must fail
  const cloneUnsplitM06 = structuredClone(validLedger);
  cloneUnsplitM06.testCasesM = cloneUnsplitM06.testCasesM.filter((m) => m.id !== 'M06b');
  cloneUnsplitM06.testCasesM.find((m) => m.id === 'M06a').id = 'M06';
  if (validateLedgerObject(cloneUnsplitM06, { checkDiskFiles: false }).length === 0) {
    failures.push('Self-test failed: validator accepted unsplit M06.');
  }

  // Negative Test 4: Unknown skill or card reference must fail
  const cloneBadRef = structuredClone(validLedger);
  cloneBadRef.capabilities[1].dynamicCards.push('UnknownMagicCard');
  if (validateLedgerObject(cloneBadRef, { checkDiskFiles: false }).length === 0) {
    failures.push('Self-test failed: validator accepted unregistered dynamicCard.');
  }

  return failures;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const ledgerPath = path.join(__dirname, 'ledger.json');
  if (!fs.existsSync(ledgerPath)) {
    console.error(`[FAIL] ledger.json not found at ${ledgerPath}`);
    process.exit(1);
  }

  const skipDisk = process.argv.includes('--no-disk-check');
  const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
  const errors = validateLedgerObject(ledger, { baseDir: __dirname, checkDiskFiles: !skipDisk });
  const selfTestFailures = runNegativeSelfTests(ledger);

  const allErrors = [...errors, ...selfTestFailures];
  if (allErrors.length > 0) {
    console.error(`[FAIL] Ledger validation failed with ${allErrors.length} error(s):`);
    for (const err of allErrors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        project: ledger.project,
        architectureId: ledger.architectureId,
        capabilitiesCount: ledger.capabilities.length,
        testCasesMCount: ledger.testCasesM.length,
        acceptanceSCount: ledger.acceptanceS.length,
        registeredSkillsCount: ledger.registries.skills.length,
        registeredCardsCount: ledger.registries.dynamicCards.length,
        negativeSelfTestsPassed: 4,
        errors: 0,
      },
      null,
      2
    )
  );
}
