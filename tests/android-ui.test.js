import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {JSDOM,VirtualConsole} from 'jsdom';
import {calculateLedger,ledgerDate} from '../public/monthly-ledger.js';
const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync(process.execPath,['scripts/build-android-assets.mjs'],{cwd:root,stdio:'pipe'});
const html=readFileSync(new URL('../android/app/src/main/assets/index.html',import.meta.url),'utf8');
const money=n=>new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY'}).format(n/100);
const settle=()=>new Promise(resolve=>setTimeout(resolve,20));
function openLedger(initial=[]){
 const state={entries:initial,budget:0,fail:false,writes:[],network:0,browserStorage:0,exported:null};
 const pages=[];
 const open=()=>{
  const errors=[];const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM(html,{url:'file:///android_asset/index.html',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
   // Model an older Android WebView: do not polyfill the missing API.
   Object.defineProperty(w.Map,'groupBy',{value:undefined,configurable:true});
   w.fetch=()=>{state.network++;throw Error('no network');};w.scrollTo=()=>{};w.confirm=()=>true;
   Object.defineProperty(w,'localStorage',{get(){state.browserStorage++;throw Error('no browser storage');}});
   Object.defineProperty(w,'indexedDB',{get(){state.browserStorage++;throw Error('no browser storage');}});
   w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
   w.YibiNative={request(path,method,text){
    const body=JSON.parse(text);let data={ok:true};
    if(path==='data')data={entries:state.entries,budget:state.budget,storageKind:'应用本地 SQLite 数据库'};
    else if(path==='entries'&&method==='PUT'){
     state.writes.push(body);
     if(state.fail)return JSON.stringify({ok:false,error:'测试写入失败'});
     state.entries=[...state.entries.filter(e=>e.id!==body.id),body];
    }else if(path.startsWith('entries/')&&method==='DELETE')state.entries=state.entries.filter(e=>e.id!==path.slice(8));
    else if(path==='restore')state.entries=body.entries;
    return JSON.stringify({ok:true,data});
   },exportFile(name,text,mime){state.exported={name,text,mime};},pickBackup(){}};
  }});
  const $=selector=>dom.window.document.querySelector(selector);
  const enter=amount=>{ $('[data-key="clear"]').click();for(const digit of amount)$('[data-key="'+digit+'"]').click(); };
  const page={dom,$,enter,errors};pages.push(page);return page;
 };
 return {state,open,close(){for(const p of pages)p.dom.window.close();}};
}
test('旧内核：空账本首次保存、连续收支、每日额度和重新打开都正常',async()=>{
 const h=openLedger();try{
  let p=h.open();await settle();assert.equal(p.$('#quick-error').hidden,true);
  p.$('[data-quick-type="income"]').click();p.enter('3000');p.$('#quick-save').click();await settle();
  assert.equal(h.state.entries.length,1);assert.equal(p.$('#monthly-balance').textContent,money(300000));
  assert.equal(p.$('#daily-allowance').textContent,money(calculateLedger(h.state.entries).allowance));
  p.$('[data-quick-type="expense"]').click();p.enter('100');p.$('#quick-save').click();await settle();
  assert.equal(h.state.entries.length,2);assert.equal(p.$('#quick-today').textContent,'今天支出 '+money(10000));assert.equal(p.$('#monthly-balance').textContent,money(290000));
  assert.equal(p.$('#expense').textContent,money(10000));assert.equal(p.$('#balance').textContent,money(290000));
  assert.equal(p.$('#daily-allowance').textContent,money(calculateLedger(h.state.entries).allowance));
  p.dom.window.close();p=h.open();await settle();assert.equal(p.$('#monthly-balance').textContent,money(290000));
  p.enter('5');assert.equal(p.$('#quick-save').disabled,false);p.$('#quick-save').click();await settle();assert.equal(h.state.entries.length,3);assert.equal(p.$('#monthly-balance').textContent,money(289500));
  p.$('#backup').click();assert.equal(JSON.parse(h.state.exported.text).entries.length,3);
  assert.deepEqual(p.errors,[]);assert.equal(h.state.network,0);assert.equal(h.state.browserStorage,0);
 }finally{h.close();}
});
test('旧内核：保存失败给出可见提示，保留金额，重试不重复记账',async()=>{
 const h=openLedger();try{const p=h.open();await settle();p.enter('8');h.state.fail=true;p.$('#quick-save').click();await settle();
 assert.equal(p.$('#quick-amount').value,'8');assert.equal(p.$('#quick-save').disabled,false);assert.equal(p.$('#toast').hidden,false);assert.match(p.$('#toast').textContent,/未保存/);
 assert.equal(h.state.entries.length,0);h.state.fail=false;p.$('#quick-save').click();await settle();assert.equal(h.state.entries.length,1);assert.equal(h.state.writes[0].id,h.state.writes[1].id);
 }finally{h.close();}
});
test('显示异常不再使已成功保存的记录被误报为失败，也不锁死下次保存',async()=>{
 const h=openLedger();try{const p=h.open();await settle();p.$('#entries').remove();p.enter('10');p.$('#quick-save').click();await settle();
 assert.equal(h.state.entries.length,1);assert.match(p.$('#quick-feedback').textContent,/已保存/);assert.match(p.$('#toast').textContent,/记录已保存/);
 p.enter('2');assert.equal(p.$('#quick-save').disabled,false);p.$('#quick-save').click();await settle();assert.equal(h.state.entries.length,2);assert.notEqual(h.state.entries[0].id,h.state.entries[1].id);
 }finally{h.close();}
});
test('升级已有账本：历史结余进存钱，本月收入减支出计算每日额度',async()=>{
 const current=ledgerDate(),monthStart=new Date(current.slice(0,7)+'-01T00:00:00Z');monthStart.setUTCDate(0);const previous=monthStart.toISOString().slice(0,10);
 const row=(id,date,type,amount)=>({id,date,type,amount,category:type==='income'?'生活费':'餐饮',note:'',created_at:date+'T00:00:00Z'});
 const records=[row('aaaabbbb-cccc-4ddd-8eee-ffffffffffff',previous,'income',10000),row('11112222-3333-4444-8555-666677778888',current,'income',50000),row('99990000-1111-4222-8333-444455556666',current,'expense',10000)];
 const h=openLedger(records);try{const p=h.open();await settle();assert.equal(p.$('#saved-money').textContent,money(10000));assert.equal(p.$('#monthly-balance').textContent,money(40000));assert.equal(p.$('#daily-allowance').textContent,money(calculateLedger(records).allowance));assert.equal(h.state.entries.length,3);assert.deepEqual(p.errors,[]);}finally{h.close();}
});
