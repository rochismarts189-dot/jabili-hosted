// The same API through the Vercel adapter, on a real libSQL database with a stand-in photo store.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { bucket, createHandler, database } from './vercel/adapter.js';
import { migrate } from './vercel/migrate.mjs';

const dir = mkdtempSync(path.join(tmpdir(), 'jabili-'));
const client = createClient({ url: 'file:' + path.join(dir, 'test.db') });
const files = new Map(), log = console.log;
const blob = {
  put: async (key, body, options) => { assert.equal(options.addRandomSuffix, false); files.set(key, await body.arrayBuffer()); },
  get: async key => files.has(key) ? { statusCode: 200, stream: new Response(files.get(key)).body } : null,
};
try {
  console.log = () => {}; await migrate(client); await migrate(client); console.log = log;
  const origin = 'https://jabili.test';
  const handle = createHandler({ DB: database(client), BUCKET: bucket(blob), ADMIN_PASSWORD: 'manager-test-password', TABLES_SECRET: 'test-only-table-secret-12345' });
  const call = async (url, data, cookie = '', extra = {}) => {
    const r = await handle(new Request(origin + url, data === undefined ? { headers: { Cookie: cookie, ...extra } } : { method: 'POST', headers: { Origin: origin, 'X-Menu': '1', Cookie: cookie, ...extra }, body: data instanceof Uint8Array ? data : JSON.stringify(data) }));
    return { r, status: r.status, data: r.headers.get('Content-Type')?.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer()), cookie: r.headers.get('Set-Cookie')?.split(';')[0] };
  };
  assert.equal((await call('/healthz')).status, 200);
  assert.equal((await call('/nothing-here')).status, 404);
  assert.equal((await call('/login', { password: 'x' }, '', { Origin: 'https://evil.test' })).status, 403);
  const manager = (await call('/login', { password: 'manager-test-password' })).cookie;
  assert.equal((await call('/logins', { role: 'counter', action: 'set', password: 'counter-test-password' }, manager)).status, 200);
  const counter = (await call('/login', { password: 'counter-test-password' })).cookie;
  assert.ok(manager && counter);
  assert.equal((await call('/menu')).data.preview, true, 'New site starts unpublished');
  const draft = (await call('/draft', undefined, manager)).data;
  assert.equal(draft.rows.length, 160);
  const photo = new Uint8Array(64); photo.set(new TextEncoder().encode('RIFF'), 0); photo.set(new TextEncoder().encode('WEBPVP8 '), 8); photo[4] = 56;
  const image = (await call('/upload', photo, manager)).data.image;
  assert.match(image, /^\/media\/[a-f0-9-]{36}\.webp$/);
  draft.rows[0].image = image;
  const saved = await call('/save', { rows: draft.rows, rev: draft.rev }, manager); assert.equal(saved.status, 200);
  assert.equal((await call(image)).status, 404, 'Draft photos stay private');
  assert.equal((await call('/publish', { rows: draft.rows, rev: saved.data.rev, confirmed: true }, manager)).status, 200);
  assert.deepEqual((await call(image)).data, photo);
  assert.equal((await call('/queue', undefined, counter)).status, 200);
  const menu = (await call('/menu')).data; assert.equal(menu.open, true); assert.equal(menu.preview, false);
  const token = new URL(draft.links[3]).searchParams.get('t');
  const d = menu.rows.find(x => x.available && !x.variants.length && x.price);
  const order = { token, receipt: 'a'.repeat(48), note: 'No onions', items: [{ id: d.id, name: d.name, option: '', qty: 2, price: d.price }] };
  const placed = await call('/order', order); assert.equal(placed.status, 201);
  assert.equal((await call('/order', order)).status, 200, 'Retry keeps one order');
  const ticket = (await call('/queue', undefined, counter)).data.tickets; assert.equal(ticket.length, 1);
  assert.equal((await call('/advance', { id: ticket[0].id, from: 'New', to: 'Preparing' }, counter)).status, 200);
  assert.equal((await call('/advance', { id: ticket[0].id, from: 'New', to: 'Preparing' }, counter)).status, 409);
  assert.equal((await call('/track', { token, receipt: order.receipt })).data.state, 'Preparing');
  assert.equal((await call('/call', { token, kind: 'Bill' })).status, 200);
  const [waiting] = (await call('/queue', undefined, counter)).data.calls; assert.equal(waiting.seat, 4);
  assert.equal((await call('/attend', waiting, counter)).status, 200);
  assert.equal((await call('/tables.zip', undefined, manager)).status, 200);
  await assert.rejects(client.batch(["INSERT INTO hidden(id,day) VALUES('x','y')", "INSERT INTO hidden(id,day) VALUES('x','y')"], 'write'));
  assert.equal((await client.execute('SELECT count(*) AS n FROM hidden')).rows[0].n, 0, 'A failed batch leaves nothing behind');
  // A visitor cannot dodge the sign-in limit by inventing Cloudflare addresses.
  for (let i = 0; i < 8; i++) assert.equal((await call('/login', { password: 'wrong' }, '', { 'CF-Connecting-IP': '10.0.0.' + i, 'X-Real-IP': '203.0.113.9' })).status, 401);
  assert.equal((await call('/login', { password: 'wrong' }, '', { 'CF-Connecting-IP': '10.0.0.99', 'X-Real-IP': '203.0.113.9' })).status, 429);
  console.log('Vercel adapter passed: setup, sign-in, publishing, photos, orders, staff calls and sign-in limit.');
} finally { console.log = log; client.close(); rmSync(dir, { recursive: true, force: true }); }
