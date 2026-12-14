const keys = [
  'JUSTONEAPI_TOKEN',
  'IKAWN_API_KEY',
  'QODER_ACCESS_TOKEN',
  'SESSION_SECRET',
  'QODER_PAT',
  'ARK_API_KEY',
  'POSTGRES_PASSWORD',
  'DATABASE_URL',
  'TEST_DATABASE_URL',
];
export function redactText(text, env = process.env) {
  let safe = String(text)
    .replace(/(?:https?:\/\/[^\s"'<>]*[?&])?token=[^\s"'<>]*/gi, '[redacted]')
    .replace(/\bBearer\s+[^\s"']+/gi, 'Bearer [redacted]')
    .replace(
      /(?:JUSTONEAPI_TOKEN|IKAWN_API_KEY|QODER_ACCESS_TOKEN|SESSION_SECRET)["']?\s*[:=]\s*["']?[^\s"',}]+/gi,
      '[redacted]',
    );
  for (const key of keys)
    if (env[key])
      safe = safe
        .replaceAll(env[key], '[redacted]')
        .replaceAll(encodeURIComponent(env[key]), '[redacted]');
  return safe.replace(
    /\b(?:JUSTONEAPI_TOKEN|IKAWN_API_KEY|QODER_ACCESS_TOKEN|SESSION_SECRET)\b/gi,
    '[redacted]',
  );
}
export function redactEvent(value, env = process.env) {
  if (value instanceof Error)
    return {
      message: redactText(value.message, env),
      stack: redactText(value.stack ?? '', env),
    };
  if (typeof value === 'string') return redactText(value, env);
  if (Array.isArray(value)) return value.map((v) => redactEvent(v, env));
  if (!value || typeof value !== 'object' || value instanceof Date)
    return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => !keys.includes(k.toUpperCase()))
      .map(([k, v]) => [redactText(k, env), redactEvent(v, env)]),
  );
}
// CLI entry points terminate on uncaught errors without Node printing the raw provider stack.
export function guardFatalErrors() {
  process.once('uncaughtException', (error) => {
    console.error(
      redactText(
        error instanceof Error ? error.message : 'arch-a startup failed',
      ),
    );
    process.exit(1);
  });
}
