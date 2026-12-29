// Cloudflare serves the other pages and photos itself (free and unlimited). The guest page and API calls reach this code.
import { handleAPI } from '../worker/backend.js';
import page from './page.js';
import { join, spread } from './live.js';
import { photos } from './photos.js';
import { firstToNotice, ring } from '../worker/alerts.js';
export { Live } from './live.js';

const encoder = new TextEncoder();
// Sends the page at once, then the menu in the same download as soon as the database answers.
function guestPage(request, url, env, ctx) {
  const menu = handleAPI(new Request(url.origin + '/menu' + url.search, { headers: request.headers }), env)
    .then(r => r.ok ? r.text() : 'null').catch(() => 'null');
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  ctx.waitUntil((async () => {
    await writer.write(encoder.encode(page.before));
    const data = (await menu).replaceAll('<', '\\u003c');
    await writer.write(encoder.encode(`<script type="application/json" id="menuData">${data}</script>${page.after}`));
    await writer.close();
  })().catch(() => {})); // The guest left before the page finished.
  return new Response(readable, { headers: { ...page.headers, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-cache' } });
}

// Someone typed or scanned an address that does not exist.
const lost = () => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found · Jabili</title><link rel="icon" href="/icon.svg"><style>body{margin:0;min-height:100dvh;display:grid;place-content:center;justify-items:center;gap:14px;padding:24px;box-sizing:border-box;text-align:center;background:radial-gradient(circle at 50% 35%,#22604e,#123c30 55%,#0a251e);color:#f6ecd6;font:17px/1.6 "Segoe UI",system-ui,sans-serif}h1{margin:0;font:400 34px/1.2 Georgia,serif;color:#f3d69b}p{margin:0 0 10px}a{padding:14px 26px;border-radius:10px;background:linear-gradient(120deg,#e2b768,#f8dfae 55%,#e2b768);color:#14382d;font-weight:600;text-decoration:none}</style><img src="/logo.svg" width="170" height="125" alt="Jabili Restaurant"><h1>This page isn’t on the menu.</h1><p>To order, scan the code on your table again.</p><a href="/">Open the menu</a></html>`, { status: 404, headers: { ...page.headers, 'Content-Type': 'text/html; charset=utf-8' } });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/' && request.method === 'GET') return guestPage(request, url, env, ctx);
    if (url.pathname === '/' && request.method === 'HEAD') return new Response(null, { headers: { ...page.headers, 'Content-Type': 'text/html; charset=utf-8' } });
    if (url.pathname === '/live') return join(request, env, url);
    // Read before the request is used up, to tell "ready" from the other steps.
    const step = url.pathname === '/advance' ? request.clone().json().catch(() => null) : null;
    const answer = await handleAPI(request, { ...env, BUCKET: photos(env.DB) });
    if (answer) spread(request, url.pathname, answer, env, ctx);
    if (request.method === 'POST' && answer?.ok) {
      const kind = url.pathname === '/order' && answer.status === 201 ? 'order' : url.pathname === '/call' ? 'call' : (await step)?.to === 'Ready' ? 'ready' : '';
      if (kind) ctx.waitUntil(ring(env.DB, kind, url.origin).catch(e => console.error('Alerts failed', e?.message)));
    }
    const late = Number(answer?.headers.get('X-Late'));
    if (late) ctx.waitUntil(firstToNotice(env.DB, late).then(first => first && ring(env.DB, 'late', url.origin)).catch(e => console.error('Alerts failed', e?.message)));
    if (!answer && request.headers.get('Accept')?.includes('text/html')) return lost();
    return answer || Response.json({ error: 'Not found' }, { status: 404, headers: { 'X-Content-Type-Options': 'nosniff' } });
  },
};
