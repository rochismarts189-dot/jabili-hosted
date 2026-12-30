import { renderSVG } from 'uqr';
import JSZip from 'jszip';
import seed from './seed.js';
import art from './art.js';
import { allowed, signingKey } from './alerts.js';

const encoder = new TextEncoder();
const jsonHeaders = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const send = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { ...jsonHeaders, ...headers } });
const fail = (message, status = 400) => { const e = new Error(message); e.status = status; throw e; };
const hex = (bytes) => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const hash = async (s) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(s)));
const random = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
// The restaurant's day starts at 4 a.m. in India, so a dish that ran out stays hidden until a late dinner is over.
const today = () => new Date(Date.now() + 19800000 - 4 * 3600000).toISOString().slice(0, 10);
// One home connection owns many IPv6 addresses, so its first half counts as one visitor.
const visitor = ip => {
  if (!ip.includes(':')) return ip;
  const [start, end] = ip.split('::').map(part => part ? part.split(':') : []);
  return (end ? [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end] : start).slice(0, 4).join(':');
};
const photoType = name => name.endsWith('.jpg') ? 'image/jpeg' : 'image/webp';
const transitions = { New: ['Preparing', 'Declined'], Preparing: ['Ready', 'Declined'], Ready: ['Served'], Served: ['Ready'], Declined: [] }; // Served can be put back for half an hour, after a wrong tap.
const routes = new Set(['/healthz','/session','/login','/logins','/logout','/menu','/changes','/order','/track','/call','/calls','/attend','/settle','/queue','/intake','/advance','/today','/seats','/links','/alerts','/draft','/save','/publish','/upload','/ocr','/qr.svg','/qr.png','/tables.zip']);
// A sign-in lasts from opening to closing time. A counter or captain device that is in use stays signed in, so it never
// stops in the middle of lunch because someone signed in late the evening before. The manager can sign those devices out.
const workday = 16 * 3600, renewal = 2 * 3600000;
const signedInCookie = id => `jabili=${id}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${workday}`;
// A screen counts as open while it keeps asking for orders. Ordering stays open for hours after that,
// because alerts, the captain and the guest's own page cover for a closed counter.
const present = 45000, serviceHours = 6 * 3600000, patience = 120000;
// Tells cloudflare/index.js that a new order has waited too long, so it can ring the captain.
const overdue = (tickets, now) => { const ids = tickets.filter(t => t.state === 'New' && t.placed < now - patience).map(t => t.id); return ids.length ? { 'X-Late': String(Math.max(...ids)) } : {}; };
const initialized = new WeakMap();
// These read everything they need in one database trip, and only fill an empty database when they find one.
const quick = new Set(['/menu','/changes','/order','/track','/call','/calls','/queue','/advance']);
const popularity = new WeakMap();
// Dishes guests really ordered: on at least 3 separate tickets in 30 days. Recounted every 6 hours and shared by every server,
// because counting reads a month of orders.
async function popularDishes(db) {
  let known = popularity.get(db);
  if (!known || known.at < Date.now() - 600000) {
    try {
      const shared = JSON.parse((await db.prepare("SELECT value FROM settings WHERE name='popular'").first().catch(() => null))?.value || 'null');
      if (shared?.at > Date.now() - 6*3600000) { popularity.set(db, { at: Date.now(), list: shared.list }); return shared.list; }
      const list = (await db.prepare("SELECT json_extract(i.value,'$.name') AS name, json_extract(i.value,'$.category') AS category, COUNT(DISTINCT t.id) AS n FROM tickets t, json_each(t.items) i WHERE t.placed>? AND t.state<>'Declined' GROUP BY 1,2 HAVING n>=3 ORDER BY n DESC,1 LIMIT 8").bind(Date.now()-30*86400000).all()).results;
      known = { at: Date.now(), list };
      await db.prepare("INSERT INTO settings(name,value) VALUES('popular',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value").bind(JSON.stringify(known)).run().catch(() => {});
    } catch (e) { console.error('Popular dishes unavailable', e?.message); known = { at: Date.now(), list: [] }; }
    popularity.set(db, known);
  }
  return known.list;
}
async function initialize(db, demo = false) {
  if (!initialized.has(db)) initialized.set(db, db.batch([
    db.prepare('INSERT OR IGNORE INTO menu(id,draft,live,rev) VALUES(1,?,?,1)').bind(JSON.stringify(seed),demo?JSON.stringify(seed):null),
    db.prepare('INSERT OR IGNORE INTO service(id,open,last_kitchen) VALUES(1,1,0)')
  ]).catch(e => { initialized.delete(db); throw e; }));
  await initialized.get(db);
}

function validate(rows) {
  const check = (ok, field) => { if (!ok) fail('Check ' + field); };
  const str = s => typeof s === 'string' && s.trim().length > 0 && s.length <= 120;
  const amount = n => n === null || (typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 100000 && Math.abs(n * 100 - Math.round(n * 100)) < .000001);
  check(Array.isArray(rows) && rows.length > 0 && rows.length <= 2000, 'menu size');
  const ids = new Set();
  for (const d of rows) {
    check(d && str(d.id) && /^[\w-]+$/.test(d.id) && !ids.has(d.id), 'unique ID'); ids.add(d.id);
    const dish = String(d.name || 'a dish without a name').slice(0, 60);
    check(str(d.category) && str(d.name) && amount(d.price) && ['v','n','m','u'].includes(d.type), 'the name, category, price and food type of ' + dish);
    for (const [k, label] of Object.entries({ te: 'Telugu name', description: 'description', sub: 'group', spice: 'spice level', allergens: 'allergens' })) check(d[k] === undefined || (typeof d[k] === 'string' && d[k].length <= 800), `the ${label} of ${dish}`);
    check(!d.image || /^\/media\/[a-f0-9-]{36}\.(webp|jpg)$/.test(d.image), 'the photo of ' + dish);
    check(typeof d.available === 'boolean' && typeof d.featured === 'boolean' && Array.isArray(d.variants) && d.variants.length <= 60, 'the choices of ' + dish);
    const names = new Set();
    for (const v of d.variants) { check(v && str(v.name) && !names.has(v.name) && amount(v.price) && ['v','n','u'].includes(v.type), 'the choices of ' + dish + '. Each needs its own name, a price and a food type'); names.add(v.name); }
    if (d.type === 'm') check(d.variants.length, dish + '. A mixed dish needs its choices');
  }
  return rows;
}
const cleanTicket = row => ({ id: row.id, seat: row.seat, items: JSON.parse(row.items), total: row.total, note: row.note, state: row.state, placed: row.placed, updated: row.updated });

export async function handleAPI(request, env) {
  const url = new URL(request.url), path = url.pathname;
  if (!routes.has(path) && !path.startsWith('/media/')) return null;
  try {
    if (!env.DB) return send({ error: 'Restaurant database is not configured.' }, 503);
    if (!['GET','POST'].includes(request.method)) return send({ error: 'Method not allowed' }, 405);
    const post = request.method === 'POST';
    if (post && (request.headers.get('Origin') !== url.origin || request.headers.get('X-Menu') !== '1')) return send({ error: 'Invalid origin' }, 403);
    const db = env.DB;
    const first = (sql, ...args) => db.prepare(sql).bind(...args).first();
    const run = (sql, ...args) => db.prepare(sql).bind(...args).run();
    const all = async (sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;
    const body = async (limit = 10000000) => {
      if (Number(request.headers.get('content-length') || 0) > limit) fail('File too large', 413);
      const reader = request.body?.getReader();
      if (!reader) return new Uint8Array();
      const chunks = []; let size = 0;
      while (true) { const {done,value} = await reader.read(); if (done) break; size += value.byteLength; if (size > limit) { await reader.cancel(); fail('File too large', 413); } chunks.push(value); }
      const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.byteLength; } return bytes;
    };
    const json = async () => { try { const value=JSON.parse(new TextDecoder().decode(await body(['/order','/track','/login','/logins','/call','/calls','/advance'].includes(path) ? 48000 : 10000000))); if(!value||typeof value!=='object'||Array.isArray(value)) fail('Invalid request data'); return value; } catch(e) { if(e.status) throw e; fail('Invalid request data'); } };

    if (!post && path === '/healthz') {
      // Verify migration-owned tables rather than reporting a database-only ping.
      await first('SELECT id FROM menu WHERE id=1');
      await first('SELECT id FROM service WHERE id=1');
      return send({ ok: true, storage: 'D1' });
    }
    const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)jabili=([a-f0-9]{64})(?:;|$)/)?.[1];
    const pass = [token ? await hash(token) : '', Date.now()];
    // These two check the sign-in as part of their own work, below.
    const board = path === '/queue' || path === '/advance';
    const session = token && !board ? await first('SELECT role,expires FROM sessions WHERE token=? AND expires>?', ...pass) : null;
    const role = session?.role || null, staff = !!role, manager = role === 'manager';
    // At most one write every two hours for each device.
    const stay = async ({ role, expires }, headers = {}) => {
      const until = Date.now() + workday * 1000;
      if (role === 'manager' || expires > until - renewal) return headers;
      const kept = await run('UPDATE sessions SET expires=? WHERE token=?', until, pass[0]).catch(() => null);
      return kept?.meta.changes ? { ...headers, 'Set-Cookie': signedInCookie(token) } : headers;
    };
    if (!post && path === '/session') return send({ role });
    // The manager's password is a host secret. The manager sets the counter and captain passwords, kept here only as keyed hashes.
    const minimum = env.DEMO_MODE === 'true' ? 8 : 16;
    const seal = async (kind, salt, password) => {
      if (!env.TABLES_SECRET || env.TABLES_SECRET.length < 24) fail('Staff access has not been configured.', 503);
      const key = await crypto.subtle.importKey('raw', encoder.encode(env.TABLES_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(`login/${kind}/${salt}/${password}`)));
    };
    const matching = async (password, logins) => { for (const l of logins) if (await seal(l.role, l.salt, password) === l.secret) return l.role; return null; };
    if (post && path === '/login') {
      if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < minimum) return send({ error: 'Staff access has not been configured.' }, 503);
      // A device that has signed in before has its own limit, so someone guessing on the restaurant Wi-Fi cannot lock the staff out.
      const [, device, proof] = request.headers.get('Cookie')?.match(/(?:^|;\s*)jabili_device=([a-f0-9]{32})\.([a-f0-9]{64})(?:;|$)/) || [];
      const known = device && await seal('device', device, '') === proof;
      const source = await hash(known ? 'device/' + device : visitor(request.headers.get('CF-Connecting-IP') || request.headers.get('X-Real-IP') || 'unknown'));
      const now = Date.now(), attempt = await first('SELECT count,started FROM login_attempts WHERE source=?', source);
      if (attempt && attempt.started > now - 60000 && attempt.count >= 8) return send({ error: 'Try again in one minute' }, 429);
      const password = String((await json()).password || '').trim(); // Phone keyboards like to add a space.
      // Counted before looking, so many guesses sent at the same moment are not all looked at.
      const guess = await first('INSERT INTO login_attempts(source,count,started) VALUES(?,1,?) ON CONFLICT(source) DO UPDATE SET count=CASE WHEN started>? THEN count+1 ELSE 1 END,started=CASE WHEN started>? THEN started ELSE excluded.started END RETURNING count', source, now, now-60000, now-60000);
      if (guess.count > 8) return send({ error: 'Try again in one minute' }, 429);
      // The manager can always sign in, even before the staff logins have been set up.
      const signedRole = await hash(password) === await hash(env.ADMIN_PASSWORD.trim()) ? 'manager' : await matching(password, await all('SELECT role,salt,secret FROM staff_logins').catch(() => []));
      if (!signedRole) return send({ error: 'Incorrect password' }, 401);
      const id = random();
      await db.batch([db.prepare('DELETE FROM login_attempts WHERE source=? OR started<?').bind(source,now-60000),db.prepare('DELETE FROM sessions WHERE expires<?').bind(now),db.prepare('INSERT INTO sessions(token,role,expires) VALUES(?,?,?)').bind(await hash(id), signedRole, now+workday*1000)]);
      const welcome = send({ ok: true, role: signedRole },200,{ 'Set-Cookie': signedInCookie(id) });
      const mine = known ? device : random(16), signature = await seal('device', mine, '').catch(() => null);
      if (signature) welcome.headers.append('Set-Cookie', `jabili_device=${mine}.${signature}; Path=/login; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000`);
      return welcome;
    }
    if (post && path === '/logout') {
      if (token) await run('DELETE FROM sessions WHERE token=?', await hash(token));
      return send({ ok: true },200,{ 'Set-Cookie':'jabili=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' });
    }
    // Seed data is runtime content; schema changes belong to deployment migrations.
    const prepare = () => initialize(db, env.DEMO_MODE === 'true');
    if (!quick.has(path)) await prepare();
    const sql = (text, ...args) => db.prepare(text).bind(...args);
    const together = async (...list) => (await db.batch(list)).map(r => r.results);
    // The settings, and how many signed-in devices can be alerted.
    const serviceNow = () => sql('SELECT service.*,(SELECT COUNT(*) FROM alerts a JOIN sessions s ON s.token=a.token WHERE s.expires>?) AS devices FROM service WHERE id=1', Date.now());
    // The menu, today's unavailable dishes and the service settings, plus anything else asked for, in one trip.
    const load = async (columns, ...extra) => {
      const read = () => together(sql(`SELECT ${columns} FROM menu WHERE id=1`), sql('SELECT id FROM hidden WHERE day=? ORDER BY id', today()), serviceNow(), ...extra);
      let found = await read();
      if (!found[0][0] || !found[2][0]) { await prepare(); found = await read(); }
      const [[menu], off, [service], ...rest] = found;
      return { menu, off: off.map(r => r.id), service: { ...service, seats: service.seats ?? 10 }, rest };
    };
    const getMenu = () => first('SELECT draft,live,rev FROM menu WHERE id=1');
    const hidden = async () => (await all('SELECT id FROM hidden WHERE day=? ORDER BY id', today())).map(r => r.id);
    const getService = async () => { const s = await first('SELECT * FROM service WHERE id=1'); return {...s, seats:s.seats ?? 10}; };
    const isOpen = s => !!s.open && s.last_staff > Date.now()-serviceHours;
    // Someone sees orders right now, or a device rings when one arrives.
    const watched = s => s.last_staff > Date.now()-present || s.devices > 0;
    const visible = (menu, off) => { const gone = new Set(off); return JSON.parse(menu.live || '[]').filter(d => !gone.has(d.id)); };
    const tableToken = async i => {
      if (!env.TABLES_SECRET || env.TABLES_SECRET.length < 24) fail('Table codes have not been configured.',503);
      const key = await crypto.subtle.importKey('raw',encoder.encode(env.TABLES_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
      const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key,encoder.encode('table/'+i)));
      return i+'.'+btoa(String.fromCharCode(...signature)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','').slice(0,13);
    };
    const origin = env.PUBLIC_URL ? new URL(env.PUBLIC_URL).origin : url.origin;
    const tableLink = async i => origin+'/?t='+await tableToken(i);
    const tableLinks = async () => Promise.all(Array.from({length:(await getService()).seats}, (_,i) => tableLink(i+1)));
    // Codes stay the same when the number of tables changes. Codes above that number stop working.
    const signedTable = async t => { const i = typeof t==='string' ? Number(t.match(/^([1-9]\d{0,2})\.[A-Za-z0-9_-]{13}$/)?.[1]) : 0; return i && await tableToken(i)===t ? i : undefined; };
    const version = ({ menu, off, service }) => hash(JSON.stringify([menu.rev,off,isOpen(service)]));
    if (!post && path === '/changes') return send({ version: await version(await load('rev')) });
    if (!post && path === '/menu') {
      const drafting = manager && url.searchParams.has('preview');
      const [now, ordered, table] = await Promise.all([load(drafting ? 'rev,live,draft' : 'rev,live,CASE WHEN live IS NULL THEN draft END AS draft'), popularDishes(db), signedTable(url.searchParams.get('t'))]);
      const { menu, off, service } = now, preview = !menu.live || drafting;
      const rows = preview ? JSON.parse(menu.draft) : visible(menu, off);
      const popular = ordered.map(p => rows.find(d => d.name === p.name && d.category === p.category)?.id).filter(Boolean);
      const references = Object.fromEntries(rows.filter(d => art[d.id]?.name === d.name && art[d.id]?.category === d.category && !d.image).map(d => [d.id,d.name]));
      return send({ rows,references, popular: preview ? [] : popular, version:await version(now), preview, seat: !preview && table <= service.seats ? table : undefined, open:!preview && isOpen(service) });
    }
    if (post && ['/order','/track'].includes(path)) {
      const b=await json(), seat=await signedTable(b.token);
      if (!seat || typeof b.receipt !== 'string' || !/^[a-f0-9]{48}$/.test(b.receipt)) return send({error:'Scan the code on your table.'},403);
      const proof=await hash(seat+':'+b.receipt), now=Date.now(), sent=sql('SELECT * FROM tickets WHERE proof=?',proof);
      const { menu, off, service, rest:[[existing]] }=await load(path==='/track'?'id':'live',sent);
      if(seat>service.seats) return send({error:'Scan the code on your table.'},403);
      const answer=ticket=>({...cleanTicket(ticket),seen:watched(service),now});
      if(path==='/track') return existing ? send(answer(existing),200,overdue([existing],now)) : send({error:'No order found'},404);
      const stamp=await hash(JSON.stringify([b.items,b.note]));
      if(existing) return existing.stamp===stamp ? send(answer(existing)) : send({error:'Order already sent. Check its status.'},409);
      if(!isOpen(service)) return send({error:'Ordering is paused. Please speak to staff.'},409);
      if(!menu.live) return send({error:'Menu not yet published.'},409);
      if(b.items?.length>50) return send({error:'Up to 50 different dishes per order. Send the rest as a second order.'},400);
      if(!Array.isArray(b.items)||!b.items.length||typeof b.note!=='string'||b.note.length>180) return send({error:'Check quantities and note.'},400);
      const rows=visible(menu,off),items=[],seen=new Set(); let total=0,units=0;
      for(const item of b.items) {
        const d=rows.find(d=>d.id===item?.id), key=JSON.stringify([item?.id,item?.option]);
        if(!d?.available||seen.has(key)||!Number.isInteger(item.qty)||item.qty<1||item.qty>99) return send({error:'Item unavailable or invalid quantity. Refresh the menu.'},409);
        seen.add(key); const v=d.variants.find(v=>v.name===item.option);
        if(d.variants.length ? !v : item.option!=='') return send({error:'Check the selected preparation.'},409);
        const price=v?v.price:d.price;
        if(price===null||(/estimated/i.test(d.description||'')&&(!v||v.name==='Half'))) return send({error:'Please confirm the price of '+d.name+' with staff and order it separately.'},409);
        if(item.price!==price||item.name!==d.name) return send({error:'The menu changed. Refresh and review your total.'},409);
        total+=Math.round(price*100)*item.qty; units+=item.qty;
        items.push({name:d.name,sub:d.sub,category:d.category,option:item.option,price,qty:item.qty,type:v?.type||d.type});
      }
      if(units>99) return send({error:'Up to 99 portions per ticket.'},400);
      // At most 12 orders a minute and 20 unanswered ones per table, so one phone cannot bury the others.
      // Unique receipt proof makes concurrent retries idempotent across Worker instances.
      const [inserted,saved]=await db.batch([sql("INSERT OR IGNORE INTO tickets(seat,proof,stamp,items,total,note,state,placed,updated) SELECT ?,?,?,?,?,?,'New',?,? WHERE (SELECT COUNT(*) FROM tickets WHERE seat=? AND placed>?)<12 AND (SELECT COUNT(*) FROM tickets WHERE state='New' AND seat=? AND placed>?)<20",seat,proof,stamp,JSON.stringify(items),total/100,b.note.trim(),now,now,seat,now-60000,seat,now-16*3600000),sent]);
      const ticket=saved.results[0];
      if(!ticket) return send({error:'Too many tickets. Ask staff or retry in one minute.'},429);
      if(ticket.stamp!==stamp) return send({error:'Order already sent. Check its status.'},409);
      return send(answer(ticket),inserted.meta.changes?201:200);
    }
    if (post && ['/call','/calls'].includes(path)) {
      const b=await json(), seat=await signedTable(b.token);
      if(!seat) return send({error:'Scan the code on your table.'},403);
      // A request nobody ticked off must not block the next guests at the same table.
      const forgotten=20*60000;
      const mine=sql('SELECT kind,placed,done FROM calls WHERE seat=? AND ((done IS NULL AND placed>?) OR done>?) ORDER BY placed',seat,Date.now()-forgotten,Date.now()-300000);
      const { service, rest:[before] }=await load('id',mine);
      if(seat>service.seats) return send({error:'Scan the code on your table.'},403);
      if(path==='/call') {
        if(!['Waiter','Bill'].includes(b.kind)) fail('Choose waiter or bill');
        if(!watched(service)) return send({error:'Our staff screen is offline. Please ask a member of staff.'},409);
        // One row per table and kind, so tapping again never queues duplicates.
        const [,after]=await together(sql('INSERT INTO calls(seat,kind,placed,done) VALUES(?,?,?,NULL) ON CONFLICT(seat,kind) DO UPDATE SET placed=excluded.placed,done=NULL WHERE calls.done IS NOT NULL OR calls.placed<?',seat,b.kind,Date.now(),Date.now()-forgotten),mine);
        return send({calls:after,now:Date.now()});
      }
      return send({calls:before,now:Date.now()});
    }
    if (path.startsWith('/media/') && !post) {
      if(!/^\/media\/[a-f0-9-]{36}\.(webp|jpg)$/.test(path)) return send({error:'Image not found'},404);
      const menu=await getMenu(); if(!manager && !menu.live?.includes(path)) return send({error:'Image not found'},404);
      const object=await env.BUCKET?.get(path.slice(1));
      return object ? new Response(object.body,{headers:{'Content-Type':photoType(path),'Cache-Control':'public,max-age=2592000,immutable','X-Content-Type-Options':'nosniff'}}) : send({error:'Image not found'},404);
    }
    // The staff board checks the sign-in and does its work in the same trip. Nothing changes unless the sign-in is valid.
    const signedIn = 'EXISTS(SELECT 1 FROM sessions WHERE token=? AND expires>?', cashier = " AND role IN ('manager','counter'))", who = sql('SELECT role,expires FROM sessions WHERE token=? AND expires>?', ...pass);
    if(!post && path==='/queue' && token) {
      // Any staff screen opens ordering for the day. The counter's presence decides whether the captain has to accept orders.
      const now=Date.now(), watching=url.searchParams.get('view')!=='captain';
      const seen=sql('UPDATE service SET last_kitchen=? WHERE id=1 AND last_kitchen<? AND ?=1 AND '+signedIn+cashier,now,now-10000,Number(watching),...pass);
      const here=sql('UPDATE service SET last_staff=? WHERE id=1 AND last_staff<? AND '+signedIn+')',now,now-10000,...pass);
      // Orders nobody closed yesterday do not come back today. The + keeps the database from reading every order ever taken.
      const live=sql("SELECT * FROM tickets WHERE (state IN ('New','Preparing','Ready') AND placed>?) OR updated>? ORDER BY +placed,id",now-16*3600000,now-12*3600000);
      const read=()=>together(who,seen,here,live,sql('SELECT * FROM service WHERE id=1'));
      // Orders must keep flowing even if the calls table has not been created yet.
      let [[[valid],,,tickets,[service]],calls]=await Promise.all([read(),all('SELECT seat,kind,placed FROM calls WHERE done IS NULL AND placed>? ORDER BY placed',now-3*3600000).catch(()=>[])]);
      if(!valid) return send({error:'Sign in to continue'},401);
      if(!service) { await prepare(); [,,,tickets,[service]]=await read(); }
      return send({role:valid.role,open:isOpen(service),counter:service.last_kitchen>now-present,seats:service.seats ?? 10,tickets:tickets.map(t=>({...cleanTicket(t),paid:!!t.paid})),calls,now},200,await stay(valid,overdue(tickets,now)));
    }
    if(post && path==='/advance' && token) {
      const b=await json(); if(!Number.isSafeInteger(b.id)||!Object.hasOwn(transitions,b.from)||!transitions[b.from].includes(b.to)) fail('Invalid action');
      // The captain can mark food ready and served. Accepting and declining belong to the counter and the manager,
      // and to the captain while the counter page is closed or when a new order has waited two minutes.
      const serving=['Ready','Served'].includes(b.to);
      const away=Date.now()-present, deciding=" AND (role<>'captain' OR (SELECT last_kitchen FROM service WHERE id=1)<? OR (state='New' AND placed<?)))", late=Date.now()-patience;
      const [valid,desk,changed]=await db.batch([who,sql('SELECT last_kitchen,(SELECT placed FROM tickets WHERE id=?) AS placed,(SELECT seat FROM tickets WHERE id=?) AS seat FROM service WHERE id=1',b.id,b.id),sql("UPDATE tickets SET state=?,updated=? WHERE id=? AND state=? AND (state<>'Served' OR updated>?) AND "+signedIn+(serving?')':deciding),b.to,Date.now(),b.id,b.from,Date.now()-30*60000,...pass,...(serving?[]:[away,late]))]);
      if(!valid.results.length) return send({error:'Sign in to continue'},401);
      if(!serving&&valid.results[0].role==='captain'&&desk.results[0]?.last_kitchen>=away&&!(b.from==='New'&&desk.results[0].placed<late)) return send({error:'Ask the counter to accept or decline orders.'},403);
      return changed.meta.changes ? send({ok:true,seat:desk.results[0]?.seat}) : send({error:'This ticket has already changed.'},409);
    }
    if(!staff) return send({error:'Sign in to continue'},401);
    if(path==='/alerts') {
      if(post) {
        const b=await json(); if(typeof b.endpoint!=='string'||!allowed(b.endpoint,env.DEMO_MODE==='true')) fail('This browser cannot receive alerts');
        await db.batch([sql('DELETE FROM alerts WHERE token NOT IN (SELECT token FROM sessions)'),b.off?sql('DELETE FROM alerts WHERE endpoint=?',b.endpoint):sql('INSERT INTO alerts(endpoint,token,added) VALUES(?,?,?) ON CONFLICT(endpoint) DO UPDATE SET token=excluded.token,added=excluded.added',b.endpoint,pass[0],Date.now())]);
        return send({ok:true});
      }
      if(url.searchParams.has('key')) return send({key:(await signingKey(db)).open});
      // What a woken device shows. Asking for it does not count as watching the orders.
      const now=Date.now(),[tickets,calls,[desk]]=await together(sql("SELECT id,seat,state,placed FROM tickets WHERE state IN ('New','Ready') AND placed>? ORDER BY updated DESC",now-16*3600000),sql('SELECT seat,kind FROM calls WHERE done IS NULL AND placed>? ORDER BY placed DESC',now-3*3600000),sql('SELECT last_kitchen FROM service WHERE id=1'));
      const tables=list=>[...new Set(list.map(t=>t.seat))].slice(0,6).join(', '), lines=[], decides=role!=='captain'||desk.last_kitchen<now-present;
      const fresh=tickets.filter(t=>t.state==='New'&&(decides||t.placed<now-patience)), ready=role==='captain'?tickets.filter(t=>t.state==='Ready'):[];
      if(fresh.length) lines.push('New order · Table '+tables(fresh));
      if(ready.length) lines.push('Ready to serve · Table '+tables(ready));
      for(const [kind,text] of [['Waiter','Needs a waiter'],['Bill','Wants the bill']]) { const asking=calls.filter(c=>c.kind===kind); if(asking.length) lines.push(text+' · Table '+tables(asking)); }
      return send({lines,home:role==='captain'?'/captain':'/counter'},200,await stay(session));
    }
    if(post && path==='/intake') { if(role==='captain') return send({error:'Ask the counter to pause orders.'},403); const b=await json(); if(typeof b.open!=='boolean') fail('Invalid action'); await run('UPDATE service SET open=? WHERE id=1',Number(b.open)); return send({open:isOpen(await getService())}); }
    if(post && path==='/attend') {
      const b=await json(); if(!Number.isInteger(b.seat)||!['Waiter','Bill'].includes(b.kind)||!Number.isSafeInteger(b.placed)) fail('Invalid action');
      const changed=await run('UPDATE calls SET done=? WHERE seat=? AND kind=? AND placed=? AND done IS NULL',Date.now(),b.seat,b.kind,b.placed);
      return changed.meta.changes ? send({ok:true,seat:b.seat}) : send({error:'Someone has already attended this table.'},409);
    }
    // Taking the money for some or all of a table's orders, or undoing that.
    if(post && path==='/settle') {
      if(role==='captain') return send({error:'Bills are paid at the counter.'},403);
      const b=await json(); if(!Number.isInteger(b.seat)||b.seat<1||b.seat>100||typeof b.paid!=='boolean'||!Array.isArray(b.ids)||!b.ids.length||b.ids.length>200||!b.ids.every(i=>Number.isSafeInteger(i)&&i>0)) fail('Invalid action');
      const now=Date.now(), [changed]=await db.batch([sql(`UPDATE tickets SET paid=? WHERE id IN (SELECT value FROM json_each(?)) AND seat=? AND state<>'Declined' AND paid IS ${b.paid?'NULL':'NOT NULL'}`,b.paid?now:null,JSON.stringify(b.ids),b.seat),...(b.paid?[sql("UPDATE calls SET done=? WHERE seat=? AND kind='Bill' AND done IS NULL",now,b.seat)]:[])]);
      return changed.meta.changes ? send({ok:true,seat:b.seat}) : send({error:'This bill has already changed.'},409);
    }
    if(!manager) return send({error:'Manager access required'},403);
    if(path==='/logins') {
      if(post) {
        const b=await json(); if(!['counter','captain'].includes(b.role)) fail('Choose counter or captain');
        const drop=sql('DELETE FROM sessions WHERE role=?',b.role);
        if(b.action==='set') {
          const password=typeof b.password==='string'?b.password.trim():'', other=await all('SELECT role,salt,secret FROM staff_logins WHERE role<>?',b.role);
          if(password.length<minimum||password.length>200) fail(`Use at least ${minimum} characters`);
          if(password===env.ADMIN_PASSWORD.trim()||await matching(password,other)) fail('Use a different password for each login');
          const salt=random(16);
          // A new password also signs out every device that used the old one.
          await db.batch([sql('INSERT INTO staff_logins(role,salt,secret,changed) VALUES(?,?,?,?) ON CONFLICT(role) DO UPDATE SET salt=excluded.salt,secret=excluded.secret,changed=excluded.changed',b.role,salt,await seal(b.role,salt,password),Date.now()),drop]);
        } else if(b.action==='off') await db.batch([sql('DELETE FROM staff_logins WHERE role=?',b.role),drop]);
        else if(b.action==='signout') await drop.run();
        else fail('Invalid action');
      }
      const [set,devices]=await together(sql('SELECT role,changed FROM staff_logins'),sql('SELECT role,COUNT(*) AS n FROM sessions WHERE expires>? GROUP BY role',Date.now()));
      return send({minimum,logins:['counter','captain'].map(kind=>({role:kind,changed:set.find(l=>l.role===kind)?.changed||null,devices:devices.find(d=>d.role===kind)?.n||0}))});
    }
    if(path==='/today') {
      const menu=await getMenu(),list=JSON.parse(menu.live||'[]').map(({id,name,category,sub,available})=>({id,name,category,sub,available}));
      if(post) { const b=await json(); if(b.day!==today()||typeof b.hide!=='boolean'||!list.some(d=>d.id===b.id&&d.name===b.name)) return send({error:'The menu or day changed. Reopen daily availability.'},409);
        if(b.hide) await run('INSERT INTO hidden(id,day) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET day=excluded.day',b.id,today()); else await run('DELETE FROM hidden WHERE id=?',b.id);
      }
      return send({list,hidden:await hidden(),day:today()});
    }
    if(post && path==='/seats') {
      const b=await json(); if(!Number.isInteger(b.count)||b.count<1||b.count>100) fail('Choose between 1 and 100 tables');
      await run('UPDATE service SET seats=? WHERE id=1',b.count); return send({links:await tableLinks()});
    }
    if(!post && path==='/links') { const menu=await getMenu(); return send({links:await tableLinks(),origin,lan:false,live:!!menu.live}); }
    if(!post && path==='/draft') { const menu=await getMenu(); return send({rows:JSON.parse(menu.draft),rev:menu.rev,origin,links:await tableLinks(),local:false,published:!!menu.live}); }
    if(post && ['/save','/publish'].includes(path)) {
      const {rows,rev,confirmed}=await json(); if(!Number.isSafeInteger(rev)) fail('Reload the page before saving.');
      const data=JSON.stringify(validate(rows)),menu=await getMenu();
      if(path==='/publish'&&(!confirmed||data!==menu.draft)) return send({error:'Save and review the draft first'},400);
      const field=path==='/save'?'draft':'live';
      const changed=await run(`UPDATE menu SET ${field}=?,rev=rev+1 WHERE id=1 AND rev=?`,data,rev);
      return changed.meta.changes ? send({rev:rev+1}) : send({error:'Draft changed elsewhere. Reload before editing.'},409);
    }
    if(post && path==='/upload') {
      if(!env.BUCKET) return send({error:'Image storage is not configured.'},503);
      const bytes=await body(5000000);
      const magic=new TextDecoder().decode(bytes.slice(0,4)),format=new TextDecoder().decode(bytes.slice(8,12));
      // iPhones and iPads prepare JPEG photos, other browsers WebP.
      const kind=magic==='RIFF'&&format==='WEBP'?'webp':bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'jpg':'';
      if(!kind) return send({error:'Choose a JPEG or WebP photograph.'},415);
      const image='/media/'+crypto.randomUUID()+'.'+kind;
      await env.BUCKET.put(image.slice(1),bytes,{httpMetadata:{contentType:photoType(image)}}); return send({image});
    }
    if(post && path==='/ocr') return send({error:'Photo text extraction is unavailable on this host. Compare the source preview and enter one dish per line, ending with its price.'},422);
    if(!post && ['/qr.svg','/qr.png','/tables.zip'].includes(path)) {
      const table=url.searchParams.get('table')||''; const seats=(await getService()).seats;
      if(table&&!(/^[1-9]\d{0,2}$/.test(table)&&Number(table)<=seats)) fail('Use table 1–'+seats);
      const qr=link=>renderSVG(link,{border:4,ecc:'M',boostEcc:false,pixelSize:24});
      if(path==='/qr.svg') return new Response(qr(table?await tableLink(Number(table)):origin+'/'),{headers:{'Content-Type':'image/svg+xml','Cache-Control':'no-store'}});
      if(path==='/qr.png') return send({error:'Use the SVG download or print table codes.'},422);
      const links=await tableLinks(),zip=new JSZip(); links.forEach((link,i)=>zip.file('Jabili-Table-'+String(i+1).padStart(2,'0')+'.svg',qr(link)));
      zip.file('Addresses.txt',links.map((link,i)=>'Table '+(i+1)+'  '+link).join('\r\n'));
      return new Response(await zip.generateAsync({type:'uint8array'}),{headers:{'Content-Type':'application/zip','Content-Disposition':'attachment; filename=Jabili-Tables.zip','Cache-Control':'no-store'}});
    }
    return send({error:'Not found'},404);
  } catch(e) {
    if(e.status) return send({error:e.message},e.status);
    console.error('Restaurant API error',e?.name,e?.message);
    return send({error:'Unable to complete this request. Please retry.'},500);
  }
}
