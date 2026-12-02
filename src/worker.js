import {calculateLedger} from '../public/monthly-ledger.js';
const encoder = new TextEncoder();
export const categories = { expense:['餐饮','购物','交通','学习','娱乐','居住','医疗','其他'], income:['生活费','工资','兼职','奖学金','红包','其他'] };
const json = (data,status=200,headers={}) => Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});
export async function sha(value) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value)))].map(v=>v.toString(16).padStart(2,'0')).join(''); }
export function validateEntry(b) {
  if (!b || !/^[a-f0-9-]{36}$/i.test(b.id||'') || !categories[b.type]?.includes(b.category)) throw Error('分类或记录编号不正确');
  if (!Number.isSafeInteger(b.amount)||b.amount<=0||b.amount>999999999) throw Error('金额应为 0.01～9,999,999.99 元');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date||'') || new Date(b.date+'T12:00:00Z').toISOString().slice(0,10)!==b.date) throw Error('日期不正确');
  if (typeof b.note!=='string'||b.note.length>200) throw Error('备注最多 200 字');
  return {id:b.id,type:b.type,amount:b.amount,category:b.category,date:b.date,note:b.note};
}
async function passwordMatches(password,stored) {
  const [salt,hash] = stored.split(':');
  if (!/^[a-f0-9]{32}$/.test(salt||'') || !/^[a-f0-9]{64}$/.test(hash||'')) return false;
  const key = await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode(salt),iterations:100000},key,256);
  const actual = [...new Uint8Array(bits)].map(v=>v.toString(16).padStart(2,'0')).join('');
  let diff=0; for(let i=0;i<hash.length;i++) diff |= hash.charCodeAt(i)^actual.charCodeAt(i); return diff===0;
}
async function api(request,env) {
  const url = new URL(request.url), path=url.pathname, method=request.method;
  if (!env.DB || !env.LEDGER_PASSWORD_HASH) return json({error:'账本尚未配置完成，请先绑定 D1 并设置登录密码。'},503);
  if (!['GET','HEAD'].includes(method)) {
    if (request.headers.get('Origin')!==url.origin) return json({error:'请求来源不正确'},403);
    if (!request.headers.get('Content-Type')?.includes('application/json')) return json({error:'请使用 JSON 请求'},415);
    if (Number(request.headers.get('Content-Length')||0)>8192) return json({error:'请求过大'},413);
  }
  const token=(request.headers.get('Cookie')||'').match(/(?:^|;\s*)ledger_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if(path==='/api/login' && method==='POST') {
    const key=await sha(request.headers.get('CF-Connecting-IP')||'local'); const now=Date.now();
    await env.DB.prepare('INSERT INTO login_limits(key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires_at < ? THEN 1 ELSE count+1 END, expires_at=CASE WHEN expires_at < ? THEN excluded.expires_at ELSE expires_at END').bind(key,now+900000,now,now).run();
    const limit=await env.DB.prepare('SELECT count FROM login_limits WHERE key=?').bind(key).first();
    if(limit.count>10) return json({error:'尝试过于频繁，请 15 分钟后重试'},429);
    const b=await request.json();
    if(typeof b.password!=='string'||b.password.length>256||!await passwordMatches(b.password,env.LEDGER_PASSWORD_HASH)) return json({error:'密码不正确'},401);
    const raw=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
    await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),env.DB.prepare('DELETE FROM login_limits WHERE expires_at < ? OR key=?').bind(now,key),env.DB.prepare('INSERT INTO sessions VALUES (?,?)').bind(await sha(raw),now+604800000)]);
    return json({ok:true},200,{'Set-Cookie':`ledger_session=${raw}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=604800`});
  }
  const session=token && await env.DB.prepare('SELECT token_hash FROM sessions WHERE token_hash=? AND expires_at>?').bind(await sha(token),Date.now()).first();
  if(!session) return json({error:'请先登录账本'},401);
  if(path==='/api/logout' && method==='POST') { await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha(token)).run(); return json({ok:true},200,{'Set-Cookie':'ledger_session=; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=0'}); }
  if(path==='/api/data' && method==='GET') {
    const [entries,budget]=await Promise.all([env.DB.prepare('SELECT * FROM entries ORDER BY date DESC,created_at DESC').all(),env.DB.prepare("SELECT value FROM settings WHERE key='budget'").first()]);
    return json({entries:entries.results,budget:Number(budget?.value||0),accounting:calculateLedger(entries.results)});
  }
  if(path==='/api/entries' && method==='PUT') {
    const b=validateEntry(await request.json()),now=new Date().toISOString();
    await env.DB.prepare('INSERT INTO entries VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET type=excluded.type,amount=excluded.amount,category=excluded.category,date=excluded.date,note=excluded.note,updated_at=excluded.updated_at').bind(b.id,b.type,b.amount,b.category,b.date,b.note,now,now).run();
    return json({ok:true});
  }
  if(path.startsWith('/api/entries/') && method==='DELETE') { await env.DB.prepare('DELETE FROM entries WHERE id=?').bind(path.split('/').pop()).run(); return json({ok:true}); }
  if(path==='/api/budget' && method==='PUT') { const b=await request.json(); if(!Number.isSafeInteger(b.amount)||b.amount<0||b.amount>999999999) throw Error('预算金额不正确'); await env.DB.prepare("INSERT INTO settings VALUES ('budget',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(String(b.amount)).run();return json({ok:true}); }
  return json({error:'接口不存在'},404);
}
export default {async fetch(request,env) {
  try {
    if(new URL(request.url).pathname.startsWith('/api/')) return await api(request,env);
    const response=await env.ASSETS.fetch(request); const headers=new Headers(response.headers);
    headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    headers.set('X-Content-Type-Options','nosniff'); headers.set('Referrer-Policy','same-origin'); return new Response(response.body,{status:response.status,headers});
  } catch(error) { if(error instanceof SyntaxError) return json({error:'请求格式错误'},400); if(/分类|金额|日期|备注/.test(error.message)) return json({error:error.message},400); console.error('Ledger request failed'); return json({error:'暂时无法保存，请稍后重试。'},500); }
}};
