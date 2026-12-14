import { guardFatalErrors } from '../domain/redact.mjs';
import { createPool, migrate, ensureUser, transaction } from './index.mjs';
import { pathToFileURL } from 'node:url';
export const DEV_USER_ID = '00000000-0000-4000-8000-000000000001';
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  guardFatalErrors();
  const pool = createPool(process.env.DATABASE_URL);
  try {
    await migrate(pool);
    await transaction(pool, (db) => ensureUser(db, DEV_USER_ID));
    console.log('Development identity ready; wardrobe starts empty');
  } finally {
    await pool.end();
  }
}
