// Read-only connectivity/key check. Never creates a live session or logs credentials.
try { process.loadEnvFile(); } catch { console.log('DIAG: .env not loaded'); }
const key = process.env.IKAWN_API_KEY?.trim();
const model = process.env.IKAWN_MODEL?.trim();
console.log('DIAG config:', JSON.stringify({
  keyPresent: Boolean(key),
  enabled: process.env.REALTIME_TRYON_ENABLED === 'true',
  providerIsIkawn: process.env.REALTIME_TRYON_PROVIDER === 'ikawn',
  model: !model ? 'default (blank model omitted)' : ['mirror-1', 'mirror-pro-1'].includes(model) ? model : 'custom model',
  proxyEnvironmentPresent: Boolean(process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy),
}));
if (!key) { console.log('DIAG: IKAWN_API_KEY is empty'); process.exitCode = 1; }
else {
  try {
    const response = await fetch('https://api.ikawn.com/v1/usage', {
      headers: { Authorization: 'Bearer ' + key }, redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    console.log('DIAG iKawn GET /usage HTTP:', response.status);
    if (response.ok) {
      const data = await response.json();
      const balances = {};
      function collect(obj, prefix = '', depth = 0) {
        if (!obj || typeof obj !== 'object' || depth > 3) return;
        for (const [name, value] of Object.entries(obj)) {
          if (typeof value === 'number' && Number.isFinite(value) && /^(available|remaining|granted|used|balance)(_seconds|_credits)?$/.test(name)) balances[prefix + name] = value;
          else if (['usage', 'account', 'data', 'credits', 'seconds'].includes(name)) collect(value, prefix + name + '.', depth + 1);
        }
      }
      collect(data);
      console.log('DIAG balances (numbers only):', JSON.stringify(balances));
      console.log('DIAG: network and API key accepted; no live session was started.');
    } else {
      const messages = { 401: 'Key expired/invalid. Check platform Keys.', 403: 'Key/account access denied.', 402: 'Check Billing and key quota.', 429: 'Rate limit; wait before checking again.' };
      console.log('DIAG:', messages[response.status] || 'Upstream HTTP error.');
      await response.body?.cancel();
    }
  } catch (error) {
    const code = error?.cause?.code ?? error?.code;
    const safe = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'CERT_HAS_EXPIRED', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'SELF_SIGNED_CERT_IN_CHAIN'].includes(code) ? code : error?.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK';
    console.log('DIAG transport:', safe);
    console.log('DIAG: check this computer network/proxy/certificates. Credentials are hidden.');
  }
}
