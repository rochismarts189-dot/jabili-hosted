// Dish photos uploaded by the manager. Kept in the same database, so nothing else has to be set up.
const table = 'CREATE TABLE IF NOT EXISTS photos (name TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL, added INTEGER NOT NULL)';
export const photos = db => ({
  async put(name, bytes, { httpMetadata }) {
    if (bytes.byteLength > 1500000) throw Object.assign(Error('This photo is too large. Choose a smaller one.'), { status: 413 });
    await db.batch([db.prepare(table), db.prepare('INSERT INTO photos(name,type,data,added) VALUES(?,?,?,?)').bind(name, httpMetadata.contentType, bytes.buffer, Date.now())]);
  },
  async get(name) {
    const row = await db.prepare('SELECT data FROM photos WHERE name=?').bind(name).first().catch(() => null);
    return row && { body: new Uint8Array(row.data) };
  },
});
