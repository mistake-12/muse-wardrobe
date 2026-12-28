import { randomUUID } from 'node:crypto';
import initial from '../domain/initial-style.json' with { type: 'json' };
import { one, all } from './index.mjs';

// The browser and the API use the same wardrobe profile. Only the API assigns
// account-owned IDs. Never copy task execution history or a simulated identity.
function wire(value) {
  if (Array.isArray(value)) return value.map(wire);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key.replace(/[A-Z]/g, c => '_' + c.toLowerCase()), wire(item),
  ]));
}

const defaults = wire(initial.profile);

// Run in the /me transaction before the client fetches the four profile tabs.
// Claim once, including for existing sessions. An empty list after deletion is
// meaningful, and must not trigger a second initialization.
export async function initializeProfile(db, owner) {
  const account = await one(db,
    `UPDATE users SET profile_initialized_at=now()
     WHERE id=$1 AND profile_initialized_at IS NULL AND NOT deleting RETURNING timezone`,
    [owner]);
  if (!account) return false;

  await db.query('INSERT INTO style_profiles(id,owner_id) VALUES($1,$2) ON CONFLICT(owner_id) DO NOTHING',
    [randomUUID(), owner]);
  const current = await one(db, 'SELECT * FROM style_profiles WHERE owner_id=$1 FOR UPDATE', [owner]);
  const list = field => JSON.stringify(current[field]?.length ? current[field] : defaults[field]);
  // Personal model settings, fit measurements and completed growth steps
  // belong to the account. Style defaults never reset them.
  await db.query(
    `UPDATE style_profiles SET style_dna=$2,representative_palette=$3,
       signature_garments=$4,common_formulas=$5,growth_plan=$6,seasonal_report=$7
     WHERE owner_id=$1`,
    [owner, list('style_dna'), list('representative_palette'), list('signature_garments'),
      list('common_formulas'), current.growth_plan ?? defaults.growth_plan,
      current.seasonal_report ?? defaults.seasonal_report]);

  const existing = await all(db, 'SELECT statement FROM memory_entries WHERE owner_id=$1', [owner]);
  const now = Date.now();
  for (const [i, m] of defaults.memories.entries()) {
    if (existing.some(row => row.statement === m.statement)) continue;
    await db.query(
      `INSERT INTO memory_entries(id,owner_id,layer,kind,scope,status,statement,evidence_refs,confidence,observed_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [randomUUID(), owner, m.layer, m.kind, m.scope, m.status, m.statement,
        JSON.stringify(['profile:initial:' + m.id]), m.confidence,
        new Date(now - defaults.memories.length + i).toISOString()]);
  }

  const reminders = await all(db, 'SELECT title FROM schedules WHERE owner_id=$1', [owner]);
  for (const [i, s] of initial.schedules.entries()) {
    if (reminders.some(row => row.title === s.title)) continue;
    await db.query(
      `INSERT INTO schedules(id,owner_id,kind,title,goal,cadence_label,cron_or_rule,timezone,
         budget_cap_fen,constraints,channel,paused,next_run_at,created_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true,NULL,$12)`,
      [randomUUID(), owner, s.kind, s.title, s.goal, s.cadenceLabel, s.cronOrRule,
        account.timezone, s.budgetCapFen, JSON.stringify(s.constraints), s.channel,
        new Date(now - initial.schedules.length + i).toISOString()]);
  }
  return true;
}
