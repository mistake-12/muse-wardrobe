export const rows = async (db, sql, args = []) =>
  (await db.query(sql, args)).rows;
export const first = async (...args) => (await rows(...args))[0];

export async function atomic(pool, fn, repeatable = false) {
  if (pool.transactionClient) return fn(pool.transactionClient);
  const db = await pool.connect();
  try {
    await db.query(
      repeatable ? 'BEGIN ISOLATION LEVEL REPEATABLE READ' : 'BEGIN',
    );
    const result = await fn(db);
    await db.query('COMMIT');
    return result;
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
}
export const ownerLock = (db, owner) =>
  db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
    'memory:' + owner,
  ]);
