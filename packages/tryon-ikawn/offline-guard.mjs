import assert from 'node:assert/strict';
import net from 'node:net';
import tls from 'node:tls';
import { syncBuiltinESMExports } from 'node:module';

// Preload in every test worker. Also catch transports bypassing global fetch.
export const attempts = { ikawn: 0, network: 0 };
function block(target) {
  attempts.network++;
  if (
    /api\.ikawn\.com/i.test(
      String(target?.url ?? target?.hostname ?? target?.host ?? target),
    )
  )
    attempts.ikawn++;
  throw new Error('OFFLINE_ONLY');
}
globalThis.fetch = async (target) => block(target);
net.Socket.prototype.connect = block;
tls.connect = block;
syncBuiltinESMExports();
process.on('exit', () => assert.deepEqual(attempts, { ikawn: 0, network: 0 }));
