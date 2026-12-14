import assert from 'node:assert/strict';
import { databaseTarget } from '../domain/isolation.mjs';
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
const testDb = process.env.TEST_DATABASE_URL
  ? databaseTarget(process.env, true)
  : null;
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const options = Array.isArray(args[0])
    ? args[0][0]
    : typeof args[0] === 'object'
      ? args[0]
      : { port: args[0], host: args[1] };
  // The legacy gateway test owns two ephemeral IPv4 loopback listeners.
  if (
    /demo-gateway\.test\.mjs$/.test(process.argv[1]) &&
    options?.host === '127.0.0.1' &&
    +options.port >= 1024 &&
    ![5179, 8787, 55432].includes(+options.port)
  )
    return connect.apply(this, args);
  if (
    testDb &&
    options?.host === testDb.hostname &&
    String(options.port) === testDb.port
  )
    return connect.apply(this, args);
  return block(options);
};
tls.connect = block;
syncBuiltinESMExports();
process.on('exit', () => assert.deepEqual(attempts, { ikawn: 0, network: 0 }));
