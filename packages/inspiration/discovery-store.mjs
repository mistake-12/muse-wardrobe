import { transaction, one } from '../db/index.mjs';
import { requireInput } from '../products/source-intent.mjs';
import { createDiscoveryLibrary } from './discovery-ranking.mjs';

// K applies this additive migration before enabling collections and experience sharing.
export const discoverySql = [
  'CREATE TABLE IF NOT EXISTS discovery_stories (id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, media_id uuid NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE, grant_data jsonb NOT NULL)',
  'CREATE TABLE IF NOT EXISTS discovery_saves (owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, section text NOT NULL, ref text NOT NULL, story_id uuid REFERENCES discovery_stories(id) ON DELETE CASCADE, snapshot jsonb NOT NULL, PRIMARY KEY(owner_id,section,ref))',
];
// No exported ambient library. Reads are scoped to one authenticated viewer and check the
// current grant on every request. Collection rows referencing a story store only its UUID.
export function discoveryStore(pool, owner) {
  requireInput(typeof owner === 'string' && owner.length);
  const transactionForViewer = pool.transactionClient
    ? (fn) => fn(pool.transactionClient)
    : (fn) => transaction(pool, fn);
  const withViewer = (fn) =>
    transactionForViewer(async (db) => {
      requireInput(
        await one(
          db,
          'SELECT 1 FROM users WHERE id=$1 AND NOT deleting FOR SHARE',
          [owner],
        ),
      );
      return fn(db);
    });
  async function load(db, id = null) {
    const { rows } = await db.query(
      "SELECT s.id,s.grant_data FROM discovery_stories s JOIN media_assets m ON m.id=s.media_id AND m.owner_id=s.owner_id JOIN users u ON u.id=s.owner_id WHERE NOT u.deleting AND m.status='ready' AND (m.expires_at IS NULL OR m.expires_at>now()) AND ($1::uuid IS NULL OR s.id=$1) AND (s.owner_id=$2::uuid OR s.grant_data->>'publicShare'='true' OR (s.grant_data->'audience') ? $3) FOR SHARE",
      [id, owner, owner],
    );
    const stories = new Map(rows.map((r) => [r.id, r.grant_data]));
    return createDiscoveryLibrary({ stories });
  }
  return {
    publish: (input) =>
      withViewer(async (db) => {
        const stories = new Map();
        const card = createDiscoveryLibrary({ stories }).publish(owner, input);
        const media = await one(
          db,
          "SELECT kind FROM media_assets WHERE id=$1 AND owner_id=$2 AND status='ready' AND (expires_at IS NULL OR expires_at>now()) FOR SHARE",
          [input.mediaRef, owner],
        );
        requireInput(
          media &&
            {
              real_wear: 'person',
              ai_preview: 'tryon_result',
              community_reference: 'garment',
            }[card.imageKind] === media.kind,
        );
        await db.query(
          'INSERT INTO discovery_stories(id,owner_id,grant_data,media_id) VALUES($1,$2,$3,$4)',
          [card.storyRef, owner, stories.get(card.storyRef), input.mediaRef],
        );
        return card;
      }),
    revoke: (id) =>
      withViewer(async (db) => {
        const r = await db.query(
          'DELETE FROM discovery_stories WHERE id=$1 AND owner_id=$2',
          [id, owner],
        );
        return r.rowCount === 1;
      }),
    experiences: (selected) =>
      withViewer(async (db) => (await load(db)).experiences(owner, selected)),
    resolveMedia: (id) =>
      withViewer(async (db) => (await load(db, id)).resolveMedia(id, owner)),
    replicate: (id, wardrobe) =>
      withViewer(async (db) =>
        (await load(db, id)).replicate(id, owner, wardrobe),
      ),
    save: (section, value) =>
      withViewer(async (db) => {
        const library = value.storyRef
          ? await load(db, value.storyRef)
          : createDiscoveryLibrary();
        const ref = library.save(owner, section, value);
        const snapshot = value.storyRef
          ? { storyRef: value.storyRef }
          : library.list(owner, section)[0];
        await db.query(
          'INSERT INTO discovery_saves(owner_id,section,ref,story_id,snapshot) VALUES($1,$2,$3,$4,$5) ON CONFLICT(owner_id,section,ref) DO UPDATE SET story_id=$4,snapshot=$5',
          [owner, section, String(ref), value.storyRef ?? null, snapshot],
        );
        return ref;
      }),
    list: (section) =>
      withViewer(async (db) => {
        const { rows } = await db.query(
          'SELECT snapshot FROM discovery_saves WHERE owner_id=$1 AND section=$2',
          [owner, section],
        );
        const library = rows.some((r) => r.snapshot.storyRef)
          ? await load(db)
          : null;
        return rows
          .map(({ snapshot }) =>
            snapshot.storyRef
              ? library.readStory(snapshot.storyRef, owner)
              : snapshot,
          )
          .filter(Boolean);
      }),
    remove: (section, ref) =>
      withViewer(
        async (db) =>
          (
            await db.query(
              'DELETE FROM discovery_saves WHERE owner_id=$1 AND section=$2 AND ref=$3',
              [owner, section, String(ref)],
            )
          ).rowCount === 1,
      ),
  };
}
