import { createClient } from '@libsql/client/http';
import * as blob from '@vercel/blob';
import { bucket, createHandler, database } from '../vercel/adapter.js';

const { TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, ADMIN_PASSWORD, KITCHEN_PASSWORD, TABLES_SECRET, PUBLIC_URL } = process.env;
// Created once per instance: the API remembers per database that the first menu is seeded.
const DB = TURSO_DATABASE_URL && database(createClient({ url: TURSO_DATABASE_URL.replace(/^libsql:/, 'https:'), authToken: TURSO_AUTH_TOKEN }));
const handler = createHandler({ DB, BUCKET: bucket(blob), ADMIN_PASSWORD, KITCHEN_PASSWORD, TABLES_SECRET, PUBLIC_URL });

export default { fetch: handler };
