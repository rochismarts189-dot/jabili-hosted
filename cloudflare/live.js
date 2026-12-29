// One small room that tells open pages "something changed". It keeps nothing and sleeps between messages.
import { DurableObject } from 'cloudflare:workers';

export class Live extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  async fetch(request) {
    if (this.ctx.getWebSockets().length >= 600) return new Response('Busy', { status: 503 });
    const room = new URL(request.url).searchParams.get('room') === 'staff' ? 'staff' : 'guest';
    const [mine, theirs] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(theirs, [room]);
    return new Response(null, { status: 101, webSocket: mine });
  }
  tell(messages) {
    for (const [room, what] of messages) for (const socket of this.ctx.getWebSockets(room)) try { socket.send(what); } catch {}
  }
  webSocketMessage() {}
  webSocketClose(socket) { try { socket.close(); } catch {} }
}

// Who hears about each successful action. Only the phones at that table need to look when its order moves.
const news = {
  '/order': [['staff', 'orders']], '/call': [['staff', 'orders']],
  '/advance': [['staff', 'orders'], ['guest', 'orders']], '/attend': [['staff', 'orders'], ['guest', 'orders']], '/settle': [['staff', 'orders'], ['guest', 'orders']],
  '/logins': [['staff', 'orders']], // A device that was signed out closes its orders at once.
  '/intake': [['staff', 'orders'], ['guest', 'menu']], '/publish': [['guest', 'menu']], '/today': [['guest', 'menu']],
};
const hub = env => env.LIVE.get(env.LIVE.idFromName('jabili'), { locationHint: 'apac' });
export const join = (request, env, url) =>
  request.headers.get('Upgrade') === 'websocket' && request.headers.get('Origin') === url.origin
    ? hub(env).fetch(request) : new Response('Not found', { status: 404 });
export function spread(request, path, response, env, ctx) {
  if (request.method !== 'POST' || !response.ok || !news[path]) return;
  const answer = ['/advance', '/attend', '/settle'].includes(path) ? response.clone().json().catch(() => ({})) : Promise.resolve({});
  ctx.waitUntil(answer.then(({ seat }) => hub(env).tell(news[path].map(([room, what]) => [room, room === 'guest' && seat ? what + ':' + seat : what]))).catch(() => {}));
}
