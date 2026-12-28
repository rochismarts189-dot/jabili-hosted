// Cloudflare serves the other pages and photos itself (free and unlimited). The guest page and API calls reach this code.
import { handleAPI } from '../worker/backend.js';
import page from './page.js';
import { join, spread } from './live.js';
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

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/' && request.method === 'GET') return guestPage(request, url, env, ctx);
    if (url.pathname === '/' && request.method === 'HEAD') return new Response(null, { headers: { ...page.headers, 'Content-Type': 'text/html; charset=utf-8' } });
    if (url.pathname === '/live') return join(request, env, url);
    const answer = await handleAPI(request, env);
    if (answer) spread(request, url.pathname, answer, env, ctx);
    return answer || Response.json({ error: 'Not found' }, { status: 404, headers: { 'X-Content-Type-Options': 'nosniff' } });
  },
};
