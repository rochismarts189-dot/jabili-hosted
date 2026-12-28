// Cloudflare serves the pages and photos itself (free and unlimited); only API calls reach this code.
import { handleAPI } from '../worker/backend.js';
export default {
  async fetch(request, env) {
    return await handleAPI(request, env) || Response.json({ error: 'Not found' }, { status: 404, headers: { 'X-Content-Type-Options': 'nosniff' } });
  },
};
