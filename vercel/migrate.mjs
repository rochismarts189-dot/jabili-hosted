// Creates the restaurant tables once. Usage: node --env-file=FILE vercel/migrate.mjs
import { readFileSync } from 'node:fs';
import { createClient } from '@libsql/client/http';
export const files = ['0000_restaurant.sql', '0002_calls.sql', '0005_staff_logins.sql', '0006_alerts.sql', '0007_paid.sql'];
export async function migrate(client) {
  await client.execute('CREATE TABLE IF NOT EXISTS applied_migrations (name TEXT PRIMARY KEY, at INTEGER NOT NULL)');
  const done = new Set((await client.execute('SELECT name FROM applied_migrations')).rows.map(r => r.name));
  for (const name of files) {
    if (done.has(name)) { console.log('Already applied', name); continue; }
    const sql = readFileSync(new URL('../drizzle/' + name, import.meta.url), 'utf8').replace(/^\uFEFF/, '');
    const steps = sql.split('--> statement-breakpoint').map(s => s.trim()).filter(Boolean);
    await client.batch([...steps, { sql: 'INSERT INTO applied_migrations(name,at) VALUES(?,?)', args: [name, Date.now()] }], 'write');
    console.log('Applied', name);
  }
}
if (process.argv[1]?.endsWith('migrate.mjs')) {
  if (!process.env.TURSO_DATABASE_URL) throw Error('TURSO_DATABASE_URL is missing');
  await migrate(createClient({ url: process.env.TURSO_DATABASE_URL.replace(/^libsql:/, 'https:'), authToken: process.env.TURSO_AUTH_TOKEN }));
}
