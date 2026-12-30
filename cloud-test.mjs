import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { handleAPI } from './worker/backend.js';
import { firstToNotice, ring } from './worker/alerts.js';
import { handleDataBridge } from './worker/data-bridge.js';

// Execute the real Worker API against SQLite through D1's asynchronous interface.
const sqlite=new DatabaseSync(':memory:');
sqlite.exec(readFileSync(new URL('./drizzle/0000_restaurant.sql',import.meta.url),'utf8').replaceAll('--> statement-breakpoint',''));
sqlite.exec(readFileSync(new URL('./drizzle/0005_staff_logins.sql',import.meta.url),'utf8').replaceAll('--> statement-breakpoint',''));
sqlite.exec(readFileSync(new URL('./drizzle/0006_alerts.sql',import.meta.url),'utf8').replaceAll('--> statement-breakpoint',''));
const callsTable=readFileSync(new URL('./drizzle/0002_calls.sql',import.meta.url),'utf8');
let trips=0;
const used=new Set();
class Statement {
  constructor(sql,args=[]) { this.sql=sql;this.args=args;used.add(sql); }
  bind(...args) { return new Statement(this.sql,args); }
  async first() { trips++; return sqlite.prepare(this.sql).get(...this.args)||null; }
  async all() { trips++; return {results:sqlite.prepare(this.sql).all(...this.args)}; }
  async run() { trips++; const r=sqlite.prepare(this.sql).run(...this.args);return {success:true,meta:{changes:r.changes,last_row_id:Number(r.lastInsertRowid)}}; }
}
const env={DB:{prepare:sql=>new Statement(sql),batch:async stmts=>{const before=trips;sqlite.exec('BEGIN');try{const results=[];for(const s of stmts)results.push(/^\s*SELECT/i.test(s.sql)?await s.all():{results:[],...await s.run()});trips=before+1;sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}},ADMIN_PASSWORD:'test-manager-very-long-secret',TABLES_SECRET:'test-tables-signing-key-do-not-use-production'};
const origin='https://jabili.example';
async function call(path,body,cookie='',extra={}) {
  const r=await handleAPI(new Request(origin+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{Origin:origin,'X-Menu':'1','Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),...extra},body:body===undefined?undefined:JSON.stringify(body)}),env);
  const text=await r.text(); let data;try{data=JSON.parse(text);}catch{data=text;} return {r,data};
}
assert.equal((await call('/healthz')).data.ok,true);
assert.equal((await call('/session')).data.role,null);
assert.equal((await call('/draft')).r.status,401);
const unpublished=(await call('/menu')).data;
assert.equal(unpublished.rows.length,160,'Public visitors can browse a draft preview');
assert.equal(unpublished.preview,true,'Unpublished menu is clearly a preview');
assert.equal(unpublished.open,false,'Unpublished preview cannot accept orders');
assert.equal(unpublished.seat,undefined,'Unpublished preview has no orderable table');
assert.equal((await call('/login',{password:env.ADMIN_PASSWORD},'',{Origin:'https://evil.test'})).r.status,403);
const managerLogin=await call('/login',{password:env.ADMIN_PASSWORD});
assert.equal(managerLogin.data.role,'manager');
assert.match(managerLogin.r.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict/);
const manager=managerLogin.r.headers.get('set-cookie').split(';')[0];
// Three logins: the manager's is a host secret, and the manager sets the other two.
const counterPassword='test-counter-long-secret', captainPassword='test-captain-long-secret';
const login=async password=>{const l=await call('/login',{password});return {status:l.r.status,role:l.data.role,cookie:l.r.headers.get('set-cookie')?.split(';')[0]};};
assert.equal((await login(counterPassword)).status,401,'Staff logins are off until the manager sets them');
assert.equal((await call('/logins')).r.status,401);
assert.equal((await call('/logins',{role:'counter',action:'set',password:'short'},manager)).r.status,400);
assert.equal((await call('/logins',{role:'chef',action:'set',password:counterPassword},manager)).r.status,400);
assert.equal((await call('/logins',{role:'counter',action:'set',password:env.ADMIN_PASSWORD},manager)).r.status,400,'Each login needs its own password');
assert.ok((await call('/logins',{role:'counter',action:'set',password:counterPassword},manager)).data.logins[0].changed);
assert.equal((await call('/logins',{role:'captain',action:'set',password:counterPassword},manager)).r.status,400,'Each login needs its own password');
await call('/logins',{role:'captain',action:'set',password:captainPassword},manager);
assert.ok(!JSON.stringify(sqlite.prepare('SELECT * FROM staff_logins').all()).includes(counterPassword),'Staff passwords are never stored');
const counterLogin=await login(counterPassword), captainLogin=await login(captainPassword), counter=counterLogin.cookie, captain=captainLogin.cookie;
assert.equal(counterLogin.role,'counter'); assert.equal(captainLogin.role,'captain');
assert.deepEqual((await call('/logins',undefined,manager)).data.logins.map(l=>l.devices),[1,1]);
for(const staff of [counter,captain]) for(const path of ['/draft','/today','/logins','/links','/qr.svg?table=1','/tables.zip']) assert.equal((await call(path,undefined,staff)).r.status,403,path+' is for the manager');
assert.equal((await call('/logins',{role:'captain',action:'off'},counter)).r.status,403);
const draft=(await call('/draft',undefined,manager)).data;
assert.equal(draft.rows.length,160);
assert.equal(draft.links.length,10);
assert.equal(new Set(draft.links).size,10);
const unpublishedToken=new URL(draft.links[0]).searchParams.get('t');
assert.equal((await call('/menu?t='+unpublishedToken)).data.seat,undefined,'Signed link remains browse-only before publication');
await call('/queue',undefined,captain); await call('/queue?view=captain',undefined,manager);
assert.equal(sqlite.prepare('SELECT last_kitchen AS t FROM service').get()?.t,0,'The captain screen does not count as the counter');
assert.ok(sqlite.prepare('SELECT last_staff AS t FROM service').get().t>0,'Any staff screen opens ordering');
assert.equal((await call('/queue',undefined,captain)).data.role,'captain');
await call('/queue',undefined,counter);
assert.equal((await call('/order',{token:unpublishedToken,receipt:'f'.repeat(48),items:[],note:''})).r.status,409,'Orders rejected until menu is published even with a kitchen online');
sqlite.prepare('UPDATE service SET last_kitchen=0,last_staff=0').run();
assert.equal((await call('/publish',{rows:draft.rows,rev:draft.rev,confirmed:false},manager)).r.status,400);
assert.equal((await call('/save',{rows:[{...draft.rows[0],price:-1}],rev:draft.rev},manager)).r.status,400);
assert.equal((await call('/publish',{rows:draft.rows,rev:draft.rev,confirmed:true},manager)).data.rev,2);
assert.equal((await call('/save',{rows:draft.rows,rev:1},manager)).r.status,409);
for(const rev of [undefined,null,'1',{},1.5]) for(const path of ['/save','/publish']) assert.equal((await call(path,{rows:draft.rows,rev,confirmed:true},manager)).r.status,400,'A menu without its version number is refused');
const token=new URL(draft.links[0]).searchParams.get('t');
assert.equal((await call('/menu?t='+token)).data.seat,1);
assert.equal((await call('/menu?t=1.forged')).data.seat,undefined);
trips=0; await call('/changes'); assert.equal(trips,1,'Phones check for menu changes in one database trip');
trips=0; await call('/track',{token,receipt:'e'.repeat(48)}); assert.equal(trips,1,'Phones check an order in one database trip');
trips=0; await call('/menu?t='+token); assert.ok(trips<=2,'The menu never waits on a chain of database trips');
const d=draft.rows.find(d=>d.available&&!d.variants.length&&d.price!==null&&!/estimated/i.test(d.description));
const order={token,receipt:'a'.repeat(48),items:[{id:d.id,name:d.name,price:d.price,option:'',qty:2}],note:'Less spicy'};
assert.equal((await call('/order',order)).r.status,409,'Nobody has opened a staff screen today');
assert.equal((await call('/queue',undefined,counter)).r.status,200);
const created=await call('/order',order); assert.equal(created.r.status,201); assert.equal(created.data.total,d.price*2);
assert.equal((await call('/order',order)).data.id,created.data.id,'Retries return same ticket');
assert.equal((await call('/order',{...order,note:'Changed note'})).r.status,409);
assert.equal((await call('/track',{token,receipt:order.receipt})).data.id,created.data.id);
assert.equal((await call('/track',{token,receipt:'b'.repeat(48)})).r.status,404);
assert.equal((await call('/track',{token:'1.forged',receipt:order.receipt})).r.status,403);
assert.equal((await call('/order',{...order,receipt:'c'.repeat(48),items:[{...order.items[0],price:1}]})).r.status,409,'Client cannot change price');
assert.equal((await call('/advance',{id:created.data.id,from:'New',to:'Served'},counter)).r.status,400);
for(const to of ['Preparing','Declined']) assert.equal((await call('/advance',{id:created.data.id,from:'New',to},captain)).r.status,403,'The captain cannot accept or decline');
sqlite.prepare('UPDATE tickets SET placed=placed-121000 WHERE id=?').run(created.data.id);
assert.equal((await call('/advance',{id:created.data.id,from:'New',to:'Preparing'},captain)).r.status,200,'After two minutes the captain can accept');
sqlite.prepare("UPDATE tickets SET state='New',placed=placed+121000 WHERE id=?").run(created.data.id);
assert.equal((await call('/advance',{id:created.data.id,from:'New',to:'Preparing'},counter)).r.status,200);
assert.equal((await call('/advance',{id:created.data.id,from:'New',to:'Preparing'},counter)).r.status,409,'Stale state rejected');
assert.equal((await call('/advance',{id:created.data.id,from:'Preparing',to:'Declined'},captain)).r.status,403);
assert.equal((await call('/advance',{id:created.data.id,from:'Preparing',to:'Ready'},captain)).r.status,200);
assert.equal((await call('/track',{token,receipt:order.receipt})).data.state,'Ready');
assert.equal((await call('/advance',{id:created.data.id,from:'Ready',to:'Served'},counter)).r.status,200);
// Waiter and bill calls
assert.deepEqual((await call('/queue',undefined,counter)).data.calls,[],'Queue works before the calls migration');
sqlite.exec(callsTable);
// The Vercel bridge reaches only its own demo tables, never the restaurant's calls.
sqlite.exec(readFileSync(new URL('./drizzle/0003_demo_calls.sql',import.meta.url),'utf8'));
const bridgeSecret='test-only-bridge-secret-'.padEnd(40,'x');
const bridge=async sql=>(await handleDataBridge(new Request('https://jabili.test/internal/data',{method:'POST',headers:{Authorization:'Bearer '+bridgeSecret},body:JSON.stringify({statements:[{sql,args:[],method:'all'}]})}),{...env,DATA_API_SECRET:bridgeSecret})).status;
assert.equal(await bridge('SELECT * FROM demo_calls'),200);
assert.equal(await bridge('SELECT * FROM calls'),400);
assert.equal(await bridge('SELECT * FROM settings'),400);
assert.equal(await bridge('SELECT * FROM alerts'),400);
assert.equal((await call('/call',{token:'1.forged',kind:'Waiter'})).r.status,403);
assert.equal((await call('/call',{token,kind:'Pizza'})).r.status,400);
const called=(await call('/call',{token,kind:'Waiter'})).data.calls;
assert.equal(called.length,1); assert.equal(called[0].done,null);
assert.equal((await call('/call',{token,kind:'Waiter'})).data.calls[0].placed,called[0].placed,'Tapping again keeps the same call');
assert.equal((await call('/call',{token,kind:'Bill'})).data.calls.length,2);
const waiting=(await call('/queue',undefined,counter)).data.calls;
assert.deepEqual(waiting.map(c=>[c.seat,c.kind]).sort(),[[1,'Bill'],[1,'Waiter']]);
const waiter=waiting.find(c=>c.kind==='Waiter');
assert.equal((await call('/attend',waiter)).r.status,401);
assert.equal((await call('/attend',waiter,counter)).r.status,200);
assert.equal((await call('/attend',waiter,counter)).r.status,409,'A call is attended once');
assert.ok((await call('/calls',{token})).data.calls.find(c=>c.kind==='Waiter').done,'Guest sees the call was answered');
assert.equal((await call('/queue',undefined,counter)).data.calls.length,1);
sqlite.prepare('UPDATE service SET last_kitchen=0,last_staff=last_staff-60000').run();
assert.equal((await call('/call',{token,kind:'Waiter'})).r.status,409,'Calls need a staff screen or a device with alerts');
// The counter page is closed: ordering continues, the guest is told, and the captain takes over.
const alone=await call('/order',{...order,receipt:'1'.repeat(48)}); assert.equal(alone.r.status,201); assert.equal(alone.data.seen,false,'The guest is told nobody is watching');
const board=(await call('/queue?view=captain',undefined,captain)).data; assert.equal(board.counter,false); assert.equal(board.open,true);
assert.equal((await call('/track',{token,receipt:'1'.repeat(48)})).data.seen,true,'The captain screen counts as watching');
assert.equal((await call('/advance',{id:alone.data.id,from:'New',to:'Preparing'},captain)).r.status,200,'The captain accepts while the counter is closed');
assert.equal((await call('/advance',{id:alone.data.id,from:'New',to:'Preparing'},captain)).r.status,409);
// Alerts
assert.equal((await call('/alerts',{endpoint:'https://fcm.googleapis.com/x'})).r.status,401);
for(const endpoint of ['https://evil.example/x','http://fcm.googleapis.com/x','https://fcm.googleapis.com.evil.example/x','http://localhost:1/x','https://a@fcm.googleapis.com/x',5]) assert.equal((await call('/alerts',{endpoint},captain)).r.status,400,'Only real notification services: '+endpoint);
const publicKey=(await call('/alerts?key',undefined,captain)).data.key; assert.equal(publicKey.length,87); assert.equal((await call('/alerts?key',undefined,counter)).data.key,publicKey,'One key for every device');
assert.equal((await call('/alerts',{endpoint:'https://fcm.googleapis.com/captain'},captain)).r.status,200); assert.equal((await call('/alerts',{endpoint:'https://fcm.googleapis.com/counter'},counter)).r.status,200);
const rung=async kind=>{const real=globalThis.fetch,to=[];globalThis.fetch=async(url,o)=>{to.push([url.split('/').pop(),o]);return new Response(null,{status:url.endsWith('gone')?410:201});};try{await ring(env.DB,kind,origin);}finally{globalThis.fetch=real;}return to;};
assert.deepEqual((await rung('order')).map(x=>x[0]).sort(),['captain','counter'],'The captain hears orders while the counter is closed');
const [,sentAlert]=(await rung('ready'))[0]; assert.equal((await rung('ready')).length,1);
const [,jwt,k]=sentAlert.headers.Authorization.match(/^vapid t=(\S+), k=(\S+)$/), [head,claim,signature]=jwt.split('.'), raw=x=>Buffer.from(x,'base64url');
assert.equal(k,publicKey); assert.equal(JSON.parse(raw(claim)).aud,'https://fcm.googleapis.com'); assert.equal(sentAlert.body,undefined,'No order details leave the restaurant');
assert.ok(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},await crypto.subtle.importKey('raw',raw(k),{name:'ECDSA',namedCurve:'P-256'},false,['verify']),raw(signature),Buffer.from(head+'.'+claim)),'The alert is signed with the published key');
sqlite.prepare('UPDATE service SET last_staff=last_staff-60000').run();
assert.equal((await call('/track',{token,receipt:'1'.repeat(48)})).data.seen,true,'A device with alerts counts as watching');
await call('/queue',undefined,counter); assert.deepEqual((await rung('order')).map(x=>x[0]),['counter'],'With the counter open, the captain is not disturbed');
await call('/alerts',{endpoint:'https://fcm.googleapis.com/gone'},counter); await rung('call'); assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM alerts WHERE endpoint LIKE '%gone'").get().n,0,'Devices that left are forgotten');
{ const real=globalThis.fetch; let tries=0; globalThis.fetch=async()=>{ tries++; if(tries===1) throw new DOMException('slow','TimeoutError'); return new Response(null,{status:tries===2?503:201}); };
try { await ring(env.DB,'order',origin); } finally { globalThis.fetch=real; } assert.equal(tries,3,'An alert is sent again after a network problem'); }
assert.ok((await call('/alerts',undefined,counter)).data.lines.includes('Wants the bill · Table 1'));
await call('/advance',{id:alone.data.id,from:'Preparing',to:'Ready'},counter); assert.ok((await call('/alerts',undefined,captain)).data.lines.includes('Ready to serve · Table 1')); await call('/advance',{id:alone.data.id,from:'Ready',to:'Served'},captain);
await call('/alerts',{endpoint:'https://fcm.googleapis.com/captain',off:true},captain); await call('/alerts',{endpoint:'https://fcm.googleapis.com/counter',off:true},counter);
sqlite.prepare("DELETE FROM tickets WHERE proof=(SELECT proof FROM tickets WHERE id=?)").run(alone.data.id);
// A request nobody ticked off does not block the next guests.
sqlite.prepare("UPDATE calls SET placed=placed-1300000 WHERE kind='Bill'").run();
assert.ok(!(await call('/calls',{token})).data.calls.some(c=>c.kind==='Bill'),'An old request is forgotten on the phone'); assert.equal((await call('/queue',undefined,counter)).data.calls.length,1,'Staff still see it');
assert.ok((await call('/call',{token,kind:'Bill'})).data.calls.find(c=>c.kind==='Bill').placed>Date.now()-60000,'The next guests can ask again');
// Yesterday's unfinished orders do not come back.
sqlite.prepare("INSERT INTO tickets(seat,proof,stamp,items,total,note,state,placed,updated) VALUES(1,'old','x','[]',1,'','New',?,?)").run(Date.now()-20*3600000,Date.now()-20*3600000);
assert.ok(!(await call('/queue',undefined,counter)).data.tickets.some(t=>t.items.length===0)); sqlite.prepare("DELETE FROM tickets WHERE proof='old'").run();
// Popular dishes come from real tickets only
const newServer=()=>{env.DB={...env.DB};}, freshCache=()=>{newServer();sqlite.prepare("DELETE FROM settings WHERE name='popular'").run();};
assert.deepEqual((await call('/menu')).data.popular,[]);
const copy=sqlite.prepare("INSERT INTO tickets(seat,proof,stamp,items,total,note,state,placed,updated) SELECT seat,?,stamp,items,total,note,?,placed,updated FROM tickets WHERE id=?");
copy.run('p1','Served',created.data.id); copy.run('p2','Declined',created.data.id); freshCache();
assert.deepEqual((await call('/menu')).data.popular,[],'Two served tickets and a declined one are not enough');
copy.run('p3','Served',created.data.id); newServer();
assert.deepEqual((await call('/menu')).data.popular,[],'Another server uses the shared count'); freshCache();
assert.deepEqual((await call('/menu')).data.popular,[d.id]);
sqlite.prepare("DELETE FROM tickets WHERE proof LIKE 'p_'").run();
const beforeVersion=(await call('/changes')).data.version;
const stock=(await call('/today',undefined,manager)).data;
assert.equal((await call('/today',{day:'1900-01-01',id:d.id,name:d.name,hide:true},manager)).r.status,409);
assert.equal((await call('/today',{day:stock.day,id:d.id,name:d.name,hide:true},manager)).r.status,200);
assert.ok(!(await call('/menu')).data.rows.some(row=>row.id===d.id));
assert.notEqual((await call('/changes')).data.version,beforeVersion);
assert.equal((await call('/order',{...order,receipt:'d'.repeat(48)})).r.status,409,'Hidden dish unavailable to new orders');
assert.equal((await call('/track',{token,receipt:order.receipt})).data.state,'Served','Existing tickets survive visibility changes');
sqlite.prepare('UPDATE hidden SET day=?').run('1900-01-01');
assert.ok((await call('/menu')).data.rows.some(row=>row.id===d.id),'Old daily hide expires');
assert.equal((await call('/intake',{open:false},captain)).r.status,403);
assert.equal((await call('/intake',{open:false},counter)).r.status,200);
assert.equal((await call('/order',{...order,receipt:'e'.repeat(48)})).r.status,409);
assert.equal((await call('/order',order)).data.id,created.data.id,'Accepted receipt retries work while paused');
await call('/intake',{open:true},counter);
sqlite.prepare('UPDATE service SET last_staff=last_staff-7*3600000').run();
assert.equal((await call('/menu')).data.open,false,'Ordering ends hours after the last staff screen closed');
assert.equal((await call('/qr.svg?table=1',undefined,manager)).r.status,200);
assert.equal((await call('/qr.svg?table=11',undefined,manager)).r.status,400);
// The number of tables is a setting. The upgrade keeps orders, calls and printed codes.
const beforeRows=['tickets','calls'].map(t=>sqlite.prepare('SELECT * FROM '+t).all());
const lastId=sqlite.prepare('SELECT max(id) AS id FROM tickets').get().id;
sqlite.exec(readFileSync(new URL('./drizzle/0004_table_count.sql',import.meta.url),'utf8'));
assert.deepEqual(['tickets','calls'].map(t=>sqlite.prepare('SELECT * FROM '+t).all()),beforeRows,'Upgrade keeps every order and call');
assert.equal(sqlite.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='index' AND tbl_name='tickets' AND sql IS NOT NULL").get().n,3);
assert.deepEqual((await call('/links',undefined,manager)).data.links,draft.links,'Still ten tables after the upgrade');
assert.equal((await call('/seats',{count:25})).r.status,401);
assert.equal((await call('/seats',{count:25},counter)).r.status,403);
for(const count of [0,101,2.5,'25',null]) assert.equal((await call('/seats',{count},manager)).r.status,400);
const more=(await call('/seats',{count:25},manager)).data.links;
assert.equal(new Set(more).size,25);
assert.deepEqual(more.slice(0,10),draft.links,'Printed codes keep working');
assert.equal((await call('/qr.svg?table=25',undefined,manager)).r.status,200);
assert.equal((await call('/qr.svg?table=26',undefined,manager)).r.status,400);
const token25=new URL(more[24]).searchParams.get('t');
assert.equal((await call('/menu?t='+token25)).data.seat,25);
assert.equal((await call('/menu?t='+token25.replace('25.','24.'))).data.seat,undefined,'A code cannot be moved to another table');
const queue25=(await call('/queue',undefined,counter)).data;
assert.equal(queue25.seats,25);
const order25=await call('/order',{...order,token:token25,receipt:'9'.repeat(48)});
assert.equal(order25.data.seat,25);
assert.ok(order25.data.id>lastId,'Order numbers are never reused');
assert.equal((await call('/call',{token:token25,kind:'Waiter'})).r.status,200);
assert.ok((await call('/queue',undefined,counter)).data.calls.some(c=>c.seat===25));
assert.equal((await call('/seats',{count:20},manager)).data.links.length,20);
assert.equal((await call('/menu?t='+token25)).data.seat,undefined,'Removed tables stop working');
assert.equal((await call('/order',{...order,token:token25,receipt:'8'.repeat(48)})).r.status,403);
await call('/seats',{count:25},manager);
assert.equal((await call('/menu?t='+token25)).data.seat,25,'The same code works again when the table returns');
assert.equal((await call('/qr.svg?table=1',undefined,counter)).r.status,403);
// The table's bill: every order that was not declined, until the counter takes the money.
sqlite.exec(readFileSync(new URL('./drizzle/0007_paid.sql',import.meta.url),'utf8'));
const billed=async(role=counter)=>(await call('/queue',undefined,role)).data.tickets.filter(t=>t.seat===25&&t.state!=='Declined'&&!t.paid).map(t=>t.id), pay=(ids,paid,role=counter,seat=25)=>call('/settle',{seat,ids,paid},role);
const id25=order25.data.id; assert.deepEqual(await billed(),[id25]);
await call('/call',{token:token25,kind:'Bill'});
assert.equal((await pay([id25],true,captain)).r.status,403); assert.equal((await pay([id25],true,'')).r.status,401); assert.equal((await pay([id25],true,counter,1)).r.status,409,'Only orders from that table');
for(const ids of [[],['1'],[0],[1.5],null]) assert.equal((await pay(ids,true)).r.status,400);
assert.equal((await pay([id25],true)).data.seat,25); assert.deepEqual(await billed(),[]); assert.equal((await pay([id25],true)).r.status,409,'Paid once');
assert.ok(!(await call('/queue',undefined,counter)).data.calls.some(c=>c.seat===25&&c.kind==='Bill'),'Paying answers the bill request');
assert.equal((await pay([id25],false)).r.status,200); assert.deepEqual(await billed(),[id25],'A wrong tap can be undone');
// A wrong tap on Mark served can be put back for half an hour.
for(const [from,to] of [['New','Preparing'],['Preparing','Ready'],['Ready','Served'],['Served','Ready'],['Ready','Served']]) assert.equal((await call('/advance',{id:id25,from,to},counter)).r.status,200,from+' to '+to);
sqlite.prepare('UPDATE tickets SET updated=? WHERE id=?').run(Date.now()-31*60000,id25); assert.equal((await call('/advance',{id:id25,from:'Served',to:'Ready'},counter)).r.status,409);
// Unanswered orders cannot pile up without end.
for(let i=0;i<20;i++) sqlite.prepare("INSERT INTO tickets(seat,proof,stamp,items,total,note,state,placed,updated) VALUES(25,?,'x','[]',1,'','New',?,?)").run('fake'+i,Date.now()-3600000,Date.now());
assert.equal((await call('/order',{...order,token:token25,receipt:'7'.repeat(48)})).r.status,429); sqlite.prepare("DELETE FROM tickets WHERE proof LIKE 'fake%'").run();
// Phone keyboards add a space after a word. A wrong dish is named, so the manager can find it.
await call('/logins',{role:'captain',action:'set',password:captainPassword+' '},manager); const spaced=await login(' '+captainPassword); assert.equal(spaced.role,'captain'); const captainAgain=spaced.cookie;
{ const now=(await call('/draft',undefined,manager)).data, wrong=change=>{const rows=structuredClone(now.rows);Object.assign(rows[3],change);return call('/save',{rows,rev:now.rev},manager);};
  for(const change of [{type:'m',variants:[]},{te:5},{price:-1},{image:'x'},{variants:[{name:'A',price:1,type:'v'},{name:'A',price:2,type:'v'}]}]) { const r=await wrong(change); assert.equal(r.r.status,400); assert.ok(r.data.error.includes(now.rows[3].name),r.data.error); } }
// A device in use stays signed in. One that signed in late last night must not stop in the middle of lunch.
const ends=role=>sqlite.prepare('SELECT expires FROM sessions WHERE role=?').get(role).expires-Date.now(), hour=3600000;
assert.equal((await call('/queue',undefined,counter)).r.headers.get('set-cookie'),null,'A fresh sign-in is not written again');
sqlite.prepare('UPDATE sessions SET expires=?').run(Date.now()+hour);
for(const [path,cookie,role] of [['/queue',counter,'counter'],['/alerts',captainAgain,'captain']]) {
  const kept=await call(path,undefined,cookie); assert.ok(kept.r.headers.get('set-cookie').startsWith(cookie+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=57600')); assert.ok(ends(role)>15.9*hour);
}
assert.equal((await call('/queue',undefined,manager)).r.headers.get('set-cookie'),null,'Nobody can sign a lost manager device out, so that sign-in always ends');
sqlite.prepare("UPDATE sessions SET expires=? WHERE role='counter'").run(Date.now()-1);
const over=await call('/queue',undefined,counter); assert.equal(over.r.status,401,'An ended sign-in cannot renew itself'); assert.equal(over.r.headers.get('set-cookie'),null);
sqlite.prepare('UPDATE sessions SET expires=?').run(Date.now()+16*hour);
// A new password, a sign-out or switching a login off takes effect on every device at once.
await call('/logins',{role:'captain',action:'signout'},manager); assert.equal((await call('/queue',undefined,captain)).r.status,401);
const again=await login(captainPassword); assert.equal(again.role,'captain');
await call('/logins',{role:'captain',action:'set',password:'another-captain-secret'},manager);
assert.equal((await call('/queue',undefined,again.cookie)).r.status,401); assert.equal((await login(captainPassword)).status,401);
await call('/logins',{role:'captain',action:'off'},manager); assert.equal((await login('another-captain-secret')).status,401);
assert.equal((await call('/queue',undefined,counter)).r.status,200,'The counter is not affected');
assert.equal((await call('/logout',{},manager)).r.status,200);
assert.equal((await call('/draft',undefined,manager)).r.status,401);
for(let i=0;i<8;i++) assert.equal((await call('/login',{password:'wrong'},'',{'CF-Connecting-IP':'test-rate-source'})).r.status,401);
assert.equal((await call('/login',{password:'wrong'},'',{'CF-Connecting-IP':'test-rate-source'})).r.status,429);
// Guesses sent at the same moment, or from many addresses of one IPv6 connection, share the same limit.
const guesses=async address=>(await Promise.all(Array.from({length:40},(_,i)=>call('/login',{password:'wrong'+i},'',{'CF-Connecting-IP':address(i)})))).filter(l=>l.r.status===401).length;
// A device that signed in before is not locked out by someone guessing on the same Wi-Fi. A made-up device is.
const wifi={'CF-Connecting-IP':'198.51.100.8'}, welcomed=(await call('/login',{password:env.ADMIN_PASSWORD},'',wifi)).r.headers.getSetCookie(), device=welcomed.find(c=>c.startsWith('jabili_device=')).split(';')[0];
assert.equal(await guesses(()=>'198.51.100.8'),8); assert.equal((await call('/login',{password:env.ADMIN_PASSWORD},'',wifi)).r.status,429); assert.equal((await call('/login',{password:env.ADMIN_PASSWORD},'jabili_device='+'a'.repeat(32)+'.'+'b'.repeat(64),wifi)).r.status,429);
assert.equal((await call('/login',{password:env.ADMIN_PASSWORD},device,wifi)).r.status,200); for(let i=0;i<8;i++) await call('/login',{password:'wrong'},device,wifi); assert.equal((await call('/login',{password:env.ADMIN_PASSWORD},device,wifi)).r.status,429,'A known device has a limit too');
assert.equal(await guesses(()=>'198.51.100.7'),8); assert.equal(await guesses(i=>'2001:db8:1:2::'+i),8); assert.equal(await guesses(i=>'2001:db8::'+(i+1).toString(16)+':1:2:3'),8);
assert.equal(sqlite.prepare('SELECT count(*) AS n FROM tickets').get().n,2);
assert.ok(!sqlite.prepare('SELECT token FROM sessions').get().token.includes(counter.split('=')[1]),'Session cookie stored as hash');
// Reading every order ever taken would use up the host's daily allowance after some weeks.
sqlite.exec('CREATE INDEX IF NOT EXISTS tickets_placed ON tickets(placed)'); // The upgrade above rebuilt the table; real databases apply 0006 last.
const slow=[...used].filter(s=>/\btickets\b/.test(s)&&!/count\(\*\) AS n FROM tickets$/i.test(s)&&sqlite.prepare('EXPLAIN QUERY PLAN '+s).all(...Array(s.split('?').length-1).fill(1)).some(p=>/^SCAN (tickets|t)\b/.test(p.detail)));
assert.ok([...used].some(s=>/\+placed,id/.test(s))); assert.deepEqual(slow,[],'No request reads the whole order history');
assert.ok(JSON.parse(sqlite.prepare("SELECT value FROM settings WHERE name='popular'").get().value).at,'Popular dishes are counted once and shared');
console.log('Cloud API passed: manager, counter and captain logins, unpublished draft, price validation, signed tables, idempotent orders, kitchen presence, transitions, daily availability, expiry, sessions, table count and rate limiting.');
sqlite.close();
