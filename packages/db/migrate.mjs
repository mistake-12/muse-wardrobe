import { guardFatalErrors } from '../domain/redact.mjs';
guardFatalErrors();
import { createPool, migrate } from './index.mjs';
const pool = createPool(process.env.DATABASE_URL);
try {
  await migrate(pool);
  console.log('Database migrations complete');
} finally {
  await pool.end();
}
