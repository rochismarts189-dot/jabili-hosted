// Writes the same pages and photos that build.mjs bundles into the worker as plain files for Vercel.
import fs from 'node:fs';
import path from 'node:path';
import assets from '../worker/assets.js';
fs.rmSync('dist/static', { recursive: true, force: true });
for (const [name, entry] of Object.entries(assets)) {
  const asset = entry.alias ? assets[entry.alias] : entry, file = path.join('dist/static', name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, asset.text ?? Buffer.from(asset.data, 'base64'));
}
console.log(`Wrote ${Object.keys(assets).length} files for Vercel.`);
