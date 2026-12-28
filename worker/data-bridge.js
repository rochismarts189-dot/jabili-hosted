// Server-to-server access for the Vercel application. No browser credentials.
export async function handleDataBridge(request, env) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/internal/')) return null;
  const denied = () => Response.json({error:'Not found'},{status:404});
  const supplied = request.headers.get('Authorization') || '';
  if (!env.DATA_API_SECRET || env.DATA_API_SECRET.length < 32) return denied();
  const digest = async value => new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
  const a=await digest(supplied), b=await digest('Bearer '+env.DATA_API_SECRET);
  let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a[i]^b[i];
  if(mismatch) return denied();
  if(url.pathname==='/internal/data' && request.method==='POST') {
    const text=await request.text(); if(text.length>1000000)return Response.json({error:'Request too large'},{status:413});
    try {
      const input=JSON.parse(text), statements=input.statements;
      if(!Array.isArray(statements)||!statements.length||statements.length>20)throw Error();
      const prepared=statements.map(s=>{
        if(typeof s.sql!=='string'||s.sql.length>6000||!/^(SELECT|INSERT|UPDATE|DELETE)\b/i.test(s.sql.trim())||s.sql.includes(';')||!Array.isArray(s.args)||!['first','all','run'].includes(s.method))throw Error();
        // This bridge is restricted to the isolated Vercel demonstration tables.
        if(/\b(?:menu|hidden|service|tickets|sessions|staff_logins|login_attempts|calls|alerts|settings)\b/i.test(s.sql))throw Error();
        return env.DB.prepare(s.sql).bind(...s.args);
      });
      let results;
      if(input.batch) results=await env.DB.batch(prepared);
      else {if(prepared.length!==1)throw Error();results=[await prepared[0][statements[0].method]()];}
      return Response.json({results},{headers:{'Cache-Control':'no-store'}});
    }catch(error){console.error('Data bridge rejected request',error?.name);return Response.json({error:'Data request failed'},{status:400});}
  }
  if(/^\/internal\/media\/[a-f0-9-]{36}\.(webp|jpg)$/.test(url.pathname)) {
    const type=url.pathname.endsWith('.jpg')?'image/jpeg':'image/webp';
    const key='vercel-demo/'+url.pathname.slice('/internal/'.length);
    if(request.method==='GET'){const object=await env.BUCKET.get(key);return object?new Response(object.body,{headers:{'Content-Type':type}}):denied();}
    if(request.method==='PUT'){
      const bytes=await request.arrayBuffer();if(bytes.byteLength>5000000)return Response.json({error:'Image too large'},{status:413});
      await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:type}});return Response.json({ok:true});
    }
  }
  return denied();
}
