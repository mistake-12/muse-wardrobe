import { randomUUID } from 'node:crypto';
import { atomic, first, rows, ownerLock } from './sql.mjs';

export const ignoreHistory = (text) =>
  /不要参考历史|不参考历史|不用记忆|忽略历史/.test(text);
export function proposePreference(
  statement,
  { profileRev, ruleKey, excludes } = {},
) {
  if (ignoreHistory(statement)) return { ephemeralNoMemory: true };
  if (/这次|本次|今天|仅限/.test(statement))
    return { scope: 'once', constraint: statement };
  if (!/以后|长期|记住/.test(statement)) return { state: 'needs_input' };
  if (!ruleKey && /通勤.*(别推|不要|避免).*窄肩/.test(statement)) {
    ruleKey = 'commute-shoulder';
    excludes = ['narrow_shoulder'];
  }
  if (!ruleKey || !Array.isArray(excludes)) return { state: 'needs_input' };
  return {
    kind: 'MemoryCard',
    id: randomUUID(),
    statement,
    ruleKey,
    excludes,
    scope: 'long_term',
    sourceType: 'explicit',
    profileRev,
    status: 'draft',
  };
}

// Called with an authenticated, server-resolved draft after confirmation.
export async function confirmPreference(pool, owner, draft) {
  if (
    draft.kind !== 'MemoryCard' ||
    draft.scope !== 'long_term' ||
    draft.status !== 'draft'
  )
    throw Error('invalid_draft');
  return atomic(pool, async (db) => {
    await ownerLock(db, owner);
    const p = await first(
      db,
      'UPDATE preferences SET revision=revision+1,updated_at=now() WHERE owner_id=$1 AND revision=$2 RETURNING revision',
      [owner, draft.profileRev],
    );
    if (!p) throw Error('stale_profile');
    const previous = await first(
      db,
      'DELETE FROM style_rules WHERE owner_id=$1 AND rule_key=$2 RETURNING id',
      [owner, draft.ruleKey],
    );
    if (previous) await db.query('SELECT invalidate_style($1)', [owner]);
    await db.query(
      'INSERT INTO style_rules(owner_id,id,rule_key,statement,excludes) VALUES($1,$2,$3,$4,$5)',
      [owner, draft.id, draft.ruleKey, draft.statement, draft.excludes],
    );
    await db.query('DELETE FROM style_artifacts WHERE owner_id=$1', [owner]);
    await db.query(
      'UPDATE style_schedules SET revision=revision+1 WHERE owner_id=$1',
      [owner],
    );
    return p;
  });
}

export async function readContext(
  pool,
  owner,
  { text = '', ephemeralNoMemory = false } = {},
) {
  if (ephemeralNoMemory || ignoreHistory(text))
    return { ephemeralNoMemory: true };
  return atomic(
    pool,
    async (db) => {
      const p = await first(
        db,
        `SELECT p.revision,p.data,b.generation,b.active_store_id,b.cleanup_pending,b.deletion_generation FROM preferences p JOIN users u ON u.id=p.owner_id LEFT JOIN memory_bindings b ON b.owner_id=p.owner_id WHERE p.owner_id=$1 AND NOT u.deleting`,
        [owner],
      );
      if (!p) throw Error('unknown_owner');
      const rules = await rows(
        db,
        'SELECT id,statement,excludes,confirmed_at FROM style_rules WHERE owner_id=$1 ORDER BY confirmed_at,id',
        [owner],
      );
      const feedback = await rows(
        db,
        'SELECT id,actually_worn,fit_by_part,comment FROM wear_feedback WHERE owner_id=$1 AND consent_to_memory AND deleted_at IS NULL ORDER BY seq',
        [owner],
      );
      return {
        profileRev: p.revision,
        preferences: p.data,
        rules,
        feedback,
        excludes: [...new Set(rules.flatMap((r) => r.excludes))],
        deletionGeneration: p.deletion_generation ?? 0,
        ...(p.active_store_id && !p.cleanup_pending
          ? { memoryStoreId: p.active_store_id, storeGeneration: p.generation }
          : {}),
      };
    },
    true,
  );
}

export async function forget(pool, owner, id) {
  return atomic(pool, async (db) => {
    await ownerLock(db, owner);
    const rule = await first(
      db,
      'DELETE FROM style_rules WHERE owner_id=$1 AND id=$2 RETURNING id',
      [owner, id],
    );
    if (rule) {
      await db.query(
        'UPDATE preferences SET revision=revision+1 WHERE owner_id=$1',
        [owner],
      );
      await db.query('SELECT invalidate_style($1)', [owner]);
    } else if (
      !(await first(
        db,
        "UPDATE wear_feedback SET deleted_at=now(),comment=NULL,fit_by_part='{}' WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL RETURNING id",
        [owner, id],
      ))
    )
      throw Error('missing_evidence');
    const state = await first(
      db,
      'SELECT deletion_generation FROM memory_bindings WHERE owner_id=$1',
      [owner],
    );
    return {
      status: state ? 'cleanup_pending_verification' : 'withdrawn',
      deletionGeneration: state?.deletion_generation,
    };
  });
}
