import { one, digest } from '../db/index.mjs';
import { withOwner, syncAll } from './memory.mjs';

export async function ensureForwardIdentity(pool, client, owner) {
  return withOwner(pool, owner, async (db) => {
    const user = await one(db, 'SELECT deleting FROM users WHERE id=$1', [owner]);
    if (!user || user.deleting) throw new Error('Unavailable Forward user');
    let binding = await one(db, 'SELECT * FROM forward_identities WHERE owner_id=$1', [owner]);
    if (!binding) {
      const external = 'muse-' + digest([client.templateId, owner]);
      const identity = await client.createIdentity(external);
      binding = await one(
        db,
        'INSERT INTO forward_identities(owner_id,identity_id,template_id) VALUES($1,$2,$3) RETURNING *',
        [owner, identity, client.templateId],
      );
    }
    if (binding.template_id !== client.templateId) throw new Error('Unexpected Forward template');
    return binding;
  });
}

export async function bindForwardStore(pool, client, owner, identity) {
  return withOwner(pool, owner, async (db) => {
    const binding = await one(
      db,
      'SELECT * FROM forward_identities WHERE owner_id=$1 AND identity_id=$2 AND template_id=$3',
      [owner, identity, client.templateId],
    );
    if (!binding) throw new Error('Missing Forward identity');
    const store = await client.defaultStore(identity);
    if (!store || (binding.active_store_id && binding.active_store_id !== store))
      throw new Error('Unexpected default memory; reconcile Dream before continuing');
    if (!binding.active_store_id) {
      await syncAll(db, client, owner, store);
      await db.query('UPDATE forward_identities SET active_store_id=$2 WHERE owner_id=$1', [
        owner,
        store,
      ]);
    }
    return store;
  });
}
