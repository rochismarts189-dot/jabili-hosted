// Plain files for Cloudflare, with the same security headers as the other hosts.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { transformSync } from 'esbuild';
import '../build.mjs';
await import('../vercel/build.mjs');
const { headers, redirects } = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
fs.writeFileSync('dist/static/_headers', headers.map(h => h.source.replace('(.*)', '*') + '\n' + h.headers.map(x => `  ${x.key}: ${x.value}`).join('\n')).join('\n') + '\n');
fs.writeFileSync('dist/static/_redirects', redirects.map(r => `${r.source} ${r.destination} 302`).join('\n') + '\n');

// Dish rows use the small photos. (The other hosts have no room for them and send the larger ones.)
for (const name of fs.readdirSync('public/dishes')) if (name.endsWith('-s.webp')) fs.copyFileSync('public/dishes/' + name, 'dist/static/dishes/' + name);

// The guest page travels as one download: its styles and scripts are written into it, and the menu follows at the end.
const read = name => fs.readFileSync('public/' + name, 'utf8');
const small = (name, loader) => transformSync(read(name), { loader, minify: true, charset: 'utf8', ...(loader === 'js' && { target: name === 'plain.js' ? 'es5' : 'es2019' }) }).code.trim();
const hashes = [];
const script = name => {
  const code = small(name, 'js');
  if (/<\/script|<!--/i.test(code)) throw Error(name + ' cannot be written into the page');
  hashes.push(`'sha256-${createHash('sha256').update(code).digest('base64')}'`);
  return `<script>${code}</script>`;
};
let html = read('index.html');
const swap = (from, to) => {
  if (html.split(from).length !== 2) throw Error('index.html changed. Update cloudflare/build.mjs: ' + from);
  html = html.replace(from, () => to);
};
swap('<html lang="en">', '<html lang="en" data-menu="below">');
swap('<script src="/early.js"></script>', script('early.js'));
swap('<link rel="stylesheet" href="/style.css" />', `<style>${small('style.css', 'css')}</style>`);
swap('<link rel="stylesheet" href="/guest.css" />', `<style>${small('guest.css', 'css')}</style>`);
swap('<script src="/effects.js"></script>', script('effects.js'));
swap('<script src="/back.js" defer></script>', '');
swap('<script src="/live.js" defer></script>', '');
swap('<script src="/moments.js" defer></script>', '');
swap('<script src="/menu.js" defer></script>', '');
swap('<script src="/plain.js" defer></script>', '');
swap('</body>', script('back.js') + script('live.js') + script('moments.js') + script('menu.js') + script('plain.js') + '<!--menu--></body>');
const [before, after] = html.split('<!--menu-->');
const security = Object.fromEntries(headers.find(h => h.source === '/(.*)').headers.map(x => [x.key, x.value]));
// Only these exact scripts may run inside the page.
security['Content-Security-Policy'] += `; script-src 'self' ${hashes.join(' ')}`;
fs.writeFileSync('cloudflare/page.js', `export default ${JSON.stringify({ before, after, headers: security })};\n`);
console.log(`Guest page: ${(before.length / 1024).toFixed(0)} KB in one download.`);
