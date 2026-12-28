// Runs the restaurant API on Vercel: Turso stands in for D1 and Vercel Blob for R2.
import { handleAPI } from '../worker/backend.js';

const plain = result => result.rows.map(row => Object.fromEntries(result.columns.map((name, i) => [name, row[i]])));
const outcome = result => ({ success: true, results: plain(result), meta: { changes: result.rowsAffected, last_row_id: Number(result.lastInsertRowid ?? 0) } });

export function database(client) {
  const statement = (sql, args = []) => ({
    sql, args,
    bind: (...values) => statement(sql, values),
    first: async () => plain(await client.execute({ sql, args }))[0] ?? null,
    all: async () => outcome(await client.execute({ sql, args })),
    run: async () => outcome(await client.execute({ sql, args })),
  });
  return {
    prepare: sql => statement(sql),
    batch: async list => (await client.batch(list.map(({ sql, args }) => ({ sql, args })), 'write')).map(outcome),
  };
}

export function bucket(blob) {
  return {
    async get(key) {
      const found = await blob.get(key, { access: 'private' });
      return found?.stream ? { body: found.stream } : null;
    },
    async put(key, bytes, options) {
      await blob.put(key, new Blob([bytes]), { access: 'private', addRandomSuffix: false, contentType: options?.httpMetadata?.contentType });
    },
  };
}

export function createHandler(env) {
  return async request => {
    const headers = new Headers(request.headers);
    // Only Cloudflare may set this header. Here a visitor could send it to dodge the sign-in limit.
    headers.delete('CF-Connecting-IP');
    const hasBody = !['GET', 'HEAD'].includes(request.method);
    const clean = new Request(request.url, { method: request.method, headers, ...(hasBody ? { body: request.body, duplex: 'half' } : {}) });
    return await handleAPI(clean, env) || Response.json({ error: 'Not found' }, { status: 404 });
  };
}
