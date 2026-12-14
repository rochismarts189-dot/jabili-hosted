import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
const types = {html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',webp:'image/webp'};
const assets = {};
for (const name of fs.readdirSync('public')) {
  if (!fs.statSync(path.join('public',name)).isFile()) continue;
  assets['/'+name] = {type:types[name.split('.').pop()] || 'application/octet-stream',data:fs.readFileSync(path.join('public',name)).toString('base64')};
}
const full = new Set(['J1','J26','J43','J81','J108','J118','J136','J128']);
for (const name of fs.readdirSync('public/dishes')) {
  if (!name.endsWith('-s.webp')) continue;
  const id=name.replace('-s.webp','');
  const thumb=fs.readFileSync('public/dishes/'+name).toString('base64');
  assets['/dishes/'+name]={type:'image/webp',data:thumb};
  assets['/dishes/'+id+'.webp']={type:'image/webp',data:full.has(id)?fs.readFileSync('public/dishes/'+id+'.webp').toString('base64'):thumb};
}
fs.writeFileSync('worker/assets.js','export default '+JSON.stringify(assets));
fs.mkdirSync('dist/server',{recursive:true});
fs.mkdirSync('dist/.openai',{recursive:true});
await build({entryPoints:['worker/index.js'],outfile:'dist/server/index.js',bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,legalComments:'none'});
fs.copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
const bytes=fs.readFileSync('dist/server/index.js');
console.log(`Built cloud app with ${Object.keys(assets).length} assets. Worker gzip ${(gzipSync(bytes).length/1024/1024).toFixed(2)} MB.`);
if(gzipSync(bytes).length>3*1024*1024) throw Error('Worker exceeds the free-plan compressed size budget');
