// Plain files for Cloudflare, with the same security headers as the other hosts.
import fs from 'node:fs';
import '../build.mjs';
await import('../vercel/build.mjs');
const { headers } = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
fs.writeFileSync('dist/static/_headers', headers.map(h => h.source.replace('(.*)', '*') + '\n' + h.headers.map(x => `  ${x.key}: ${x.value}`).join('\n')).join('\n') + '\n');
