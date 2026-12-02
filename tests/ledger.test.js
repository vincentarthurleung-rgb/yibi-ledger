import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {calculateLedger,ledgerDate} from '../public/monthly-ledger.js';
import {pbkdf2Sync} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
const workerModules=['../src/worker.js','../public/monthly-ledger.js'].map(path=>({type:'ESModule',path:fileURLToPath(new URL(path,import.meta.url)),contents:readFileSync(new URL(path,import.meta.url),'utf8')}));
const createMF=opts=>new Miniflare(convertV4MiniflareOptions(opts));
import {validateEntry} from '../src/worker.js';
const base={id:'aaaabbbb-cccc-4ddd-8eee-ffffffffffff',type:'expense',category:'餐饮',amount:1234,date:'2026-12-02',note:'午饭'};
test('金额、分类、真实日期校验',()=>{assert.equal(validateEntry(base).amount,1234);for(const patch of [{amount:0},{amount:1.1},{amount:1000000000},{date:'2026-02-30'},{category:'不存在'},{note:'x'.repeat(201)}])assert.throws(()=>validateEntry({...base,...patch}));});
test('D1 全流程：登录隔离、收支增改删、预算、会话退出、来源校验',async()=>{
 const salt='a'.repeat(32),hash=pbkdf2Sync('test-password-123',salt,100000,32,'sha256').toString('hex');
 const mf=createMF({modules:workerModules,modulesRoot:fileURLToPath(new URL('../',import.meta.url)),compatibilityDate:'2026-12-01',d1Databases:['DB'],bindings:{LEDGER_PASSWORD_HASH:salt+':'+hash}});
 try{
 const db=await mf.getD1Database('DB');for(const s of readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8').split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(s).run();
 let cookie='';const req=(path,method='GET',body,origin='https://ledger.test')=>mf.dispatchFetch('https://ledger.test/api/'+path,{method,headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:body===undefined?undefined:JSON.stringify(body)});
 assert.equal((await req('data')).status,401);
 assert.equal((await req('login','POST',{password:'wrong'})).status,401);
 let r=await req('login','POST',{password:'test-password-123'});assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict/);cookie=r.headers.get('set-cookie').split(';')[0];
 assert.equal((await req('entries','PUT',base,'https://evil.test')).status,403);
 assert.equal((await req('entries','PUT',{...base,amount:-1})).status,400);
 assert.equal((await req('entries','PUT',base)).status,200);
 assert.equal((await req('entries','PUT',{...base,amount:1500,note:'更新'})).status,200);
 const income={...base,id:'11112222-3333-4444-8555-666677778888',type:'income',category:'生活费',amount:200000};assert.equal((await req('entries','PUT',income)).status,200);
 assert.equal((await req('budget','PUT',{amount:300000})).status,200);
 let data=await (await req('data')).json();assert.equal(data.entries.length,2);assert.equal(data.entries.find(e=>e.id===base.id).amount,1500);assert.equal(data.budget,300000);assert.deepEqual(data.accounting,calculateLedger(data.entries,ledgerDate()));
 assert.equal((await req('entries/'+base.id,'DELETE',{})).status,200);data=await (await req('data')).json();assert.equal(data.entries.length,1);
 assert.equal((await req('logout','POST',{})).status,200);assert.equal((await req('data')).status,401);
 }finally{await mf.dispose();}
});
test('未配置时关闭 API',async()=>{const mf=createMF({modules:workerModules,modulesRoot:fileURLToPath(new URL('../',import.meta.url)),compatibilityDate:'2026-12-01'});try{assert.equal((await mf.dispatchFetch('https://ledger.test/api/data')).status,503);}finally{await mf.dispose();}});
