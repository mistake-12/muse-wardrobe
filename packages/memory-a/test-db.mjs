import { readFile } from 'node:fs/promises';
import { U1, U2 } from '../domain/fixtures-i0.mjs';
export const embedded = await import('@electric-sql/pglite').catch((e) => {
  if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
});
export const sqlTest = {
  skip: embedded
    ? false
    : 'Install @electric-sql/pglite@0.6.3 in packages/memory-a to run SQL integration',
};
export async function makeDb(t) {
  const db = new embedded.PGlite();
  t.after(() => db.close());
  for (const path of [
    '../db/schema.sql',
    '../db/i0.sql',
    'schema.sql',
    'schema.sql',
  ])
    await db.exec(await readFile(new URL(path, import.meta.url), 'utf8'));
  for (const owner of [U1, U2]) {
    await db.query('INSERT INTO users(id,identity_subject) VALUES($1,$2)', [
      owner,
      owner,
    ]);
    await db.query('INSERT INTO preferences(owner_id) VALUES($1)', [owner]);
    await db.query(
      'INSERT INTO memory_bindings(owner_id,active_store_id) VALUES($1,$2)',
      [owner, owner === U1 ? 'store-a' : 'store-b'],
    );
  }
  // PGlite is a single PostgreSQL session. Queue checkouts, not worker operations.
  let tail = Promise.resolve();
  return {
    async connect() {
      const prev = tail;
      let release;
      tail = new Promise((done) => {
        release = done;
      });
      await prev;
      return { query: db.query.bind(db), release };
    },
    async query(...args) {
      const c = await this.connect();
      try {
        return await c.query(...args);
      } finally {
        c.release();
      }
    },
  };
}
export function provider() {
  const stores = new Map(),
    versions = [],
    submits = [];
  const items = (store) => {
    if (!stores.has(store)) stores.set(store, []);
    return stores.get(store);
  };
  return {
    stores,
    versions,
    submits,
    items,
    createMemory(store, doc) {
      const item = { ...doc, id: crypto.randomUUID() };
      items(store).push(item);
      return item;
    },
    listMemories: (store) => ({ data: items(store) }),
    getMemory: (store, id) => items(store).find((i) => i.id === id),
    updateMemory(store, id, content) {
      const item = this.getMemory(store, id);
      item.content = content;
      return item;
    },
    deleteMemory(store, id) {
      versions.push({ store, id, redacted: false });
      stores.set(
        store,
        items(store).filter((i) => i.id !== id),
      );
    },
    listMemoryVersions: (store) => ({
      items: versions.filter((v) => v.store === store),
    }),
    redactMemoryVersion(store, id) {
      versions.find((v) => v.store === store && v.id === id).redacted = true;
    },
    createDream(store, ids) {
      submits.push([...ids]);
      return { id: 'drm_' + submits.length };
    },
    getDream(id) {
      return {
        id,
        status: 'completed',
        outputs: [{ type: 'memory_store', id: 'output-' + id }],
      };
    },
  };
}
export const probes = (client) =>
  [U1, U2].map((owner, index) => {
    const store = 'probe' + (index + 1);
    return {
      owner,
      store,
      client: {
        createMemory: (...a) => client.createMemory(...a),
        deleteMemory: (...a) => client.deleteMemory(...a),
        listMemories: (...a) => client.listMemories(...a),
        getMemory: (s, id) => {
          if (s !== store)
            throw Object.assign(Error('forbidden'), { status: 403 });
          return client.getMemory(s, id);
        },
      },
    };
  });
