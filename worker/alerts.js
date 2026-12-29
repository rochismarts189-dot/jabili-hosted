// Notifications for staff devices whose page is closed. The message itself is empty:
// the device wakes up and asks this site what is new, so no order details pass through Google, Apple or Microsoft.
const encoder = new TextEncoder();
const base64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const curve = { name: 'ECDSA', namedCurve: 'P-256' };

// Only the browsers' own notification services may be contacted.
export function allowed(endpoint, demo) {
  try {
    const url = new URL(endpoint);
    if (demo && url.hostname === 'localhost') return true;
    return endpoint.length <= 1000 && url.protocol === 'https:' && !url.port && !url.username && /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/.test(url.hostname);
  } catch { return false; }
}

// The site makes its own signing key the first time a device turns alerts on.
export async function signingKey(db) {
  const read = async () => JSON.parse((await db.prepare("SELECT value FROM settings WHERE name='alert_key'").first())?.value || 'null');
  let jwk = await read();
  if (!jwk) {
    const { privateKey } = await crypto.subtle.generateKey(curve, true, ['sign', 'verify']);
    await db.prepare("INSERT OR IGNORE INTO settings(name,value) VALUES('alert_key',?)").bind(JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey))).run();
    jwk = await read(); // Another request may have been first.
  }
  const part = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  return { jwk, open: base64url([4, ...part(jwk.x), ...part(jwk.y)]) };
}

// Who hears about what: orders ring at the counter, and at the captain's while the counter is closed. Calls ring everywhere. Ready food rings at the captain's.
const wanted = {
  order: "(s.role<>'captain' OR (SELECT last_kitchen FROM service WHERE id=1)<?)",
  call: '?>0',
  ready: "(s.role='captain' AND ?>0)",
  late: "(s.role='captain' AND ?>0)", // The counter page is open, but nobody has accepted the order for two minutes.
};
// Many screens notice the same late order. Only the first one rings.
export const firstToNotice = async (db, id) => (await db.prepare("INSERT INTO settings(name,value) VALUES('late_order',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value WHERE CAST(settings.value AS INTEGER)<?").bind(String(id), id).run()).meta.changes > 0;
export async function ring(db, kind, origin) {
  const now = Date.now();
  const { results } = await db.prepare(`SELECT a.endpoint FROM alerts a JOIN sessions s ON s.token=a.token WHERE s.expires>? AND ${wanted[kind]} ORDER BY a.added DESC LIMIT 20`).bind(now, now - 45000).all();
  if (!results.length) return;
  const { jwk, open } = await signingKey(db);
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d }, curve, false, ['sign']);
  const passes = new Map();
  const pass = async audience => {
    const claim = [{ typ: 'JWT', alg: 'ES256' }, { aud: audience, exp: Math.floor(now / 1000) + 3600, sub: origin }].map(x => base64url(encoder.encode(JSON.stringify(x)))).join('.');
    return `vapid t=${claim}.${base64url(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(claim)))}, k=${open}`;
  };
  await Promise.all(results.map(async ({ endpoint }) => {
    try {
      const audience = new URL(endpoint).origin;
      if (!passes.has(audience)) passes.set(audience, pass(audience));
      const headers = { Authorization: await passes.get(audience), TTL: '900', Urgency: 'high', Topic: 'jabili' };
      // A short network problem must not lose an order's alert. A repeat replaces the first one on the device.
      let answer;
      for (const [pause, limit] of [[0, 4000], [1000, 6000], [2000, 8000]]) {
        if (pause) await new Promise(r => setTimeout(r, pause));
        answer = await fetch(endpoint, { method: 'POST', headers, signal: AbortSignal.timeout(limit) }).catch(e => ({ status: e?.name }));
        if (answer.ok || (answer.status >= 400 && answer.status < 500 && answer.status !== 429)) break;
      }
      // The browser was removed or alerts were switched off there.
      if ([404, 410].includes(answer.status)) await db.prepare('DELETE FROM alerts WHERE endpoint=?').bind(endpoint).run();
      else if (!answer.ok) console.error('Alert refused', audience, answer.status);
    } catch (e) { console.error('Alert not delivered', e?.name); }
  }));
}
