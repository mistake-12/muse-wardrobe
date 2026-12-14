import { PGlite } from '@electric-sql/pglite';
// One disposable PostgreSQL session. Serial tests can nest ledger transactions
// via savepoints. Concurrent checkout tests use the exclusive queue instead.
export function embeddedPool({ nested = false } = {}) {
  const db = new PGlite({ parsers: { 20: String } });
  let tail = Promise.resolve(),
    depth = 0;
  async function query(sql, params = []) {
    if (!params.length && sql.includes(';')) return (await db.exec(sql)).at(-1);
    if (nested) {
      if (sql.startsWith('BEGIN') && depth++ > 0)
        sql = 'SAVEPOINT test_' + depth;
      else if (['COMMIT', 'ROLLBACK'].includes(sql) && depth-- > 1)
        sql =
          (sql === 'COMMIT' ? 'RELEASE SAVEPOINT ' : 'ROLLBACK TO SAVEPOINT ') +
          'test_' +
          (depth + 1);
    }
    const result = await db.query(sql, params);
    return { ...result, rowCount: result.affectedRows ?? result.rows.length };
  }
  return {
    async connect() {
      if (nested) return { query, release() {} };
      const before = tail;
      let release;
      tail = new Promise((done) => {
        release = done;
      });
      await before;
      return { query, release };
    },
    async query(...args) {
      const c = await this.connect();
      try {
        return await c.query(...args);
      } finally {
        c.release();
      }
    },
    end: () => db.close(),
  };
}
