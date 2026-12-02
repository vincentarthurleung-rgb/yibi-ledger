import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LocalLedgerStore} from '../public/local-storage.js';
class MemoryStorage{constructor(){this.map=new Map();this.fail=false;}getItem(k){return this.map.get(k)??null;}setItem(k,v){if(this.fail)throw Error('QuotaExceededError');this.map.set(k,v);}removeItem(k){this.map.delete(k);}}
const entry={id:'aaaabbbb-cccc-4ddd-8eee-ffffffffffff',date:'2026-12-02',type:'income',category:'生活费',amount:200000,note:'本机'};
test('本地保存：重新打开保留账单，编辑不重复，删除和预算持久化',async()=>{
 const storage=new MemoryStorage(),first=new LocalLedgerStore({indexedDB:null,storage});
 await first.request('entries','PUT',entry);await first.request('budget','PUT',{amount:300000});
 const reopened=new LocalLedgerStore({indexedDB:null,storage});let data=await reopened.request('data');assert.equal(data.entries.length,1);assert.equal(data.entries[0].amount,200000);assert.equal(data.budget,300000);
 await reopened.request('entries','PUT',{...entry,amount:12345});data=await first.request('data');assert.equal(data.entries.length,1);assert.equal(data.entries[0].amount,12345);
 await reopened.request('entries/'+entry.id,'DELETE');assert.equal((await first.request('data')).entries.length,0);
});
test('无权限不显示保存成功，配额失败不丢失已有账单',async()=>{
 const unavailable=new LocalLedgerStore({indexedDB:null,storage:null});await assert.rejects(unavailable.request('data'),/不允许保存/);
 const storage=new MemoryStorage(),store=new LocalLedgerStore({indexedDB:null,storage});await store.request('entries','PUT',entry);storage.fail=true;await assert.rejects(store.request('entries','PUT',{...entry,amount:100}),/未保存/);assert.equal((await store.request('data')).entries[0].amount,200000);
});
test('损坏数据不会被覆盖，备份合并导入整体校验后才写入',async()=>{
 const broken=new MemoryStorage();broken.map.set('yibi.personal.snapshot.v1','BROKEN');await assert.rejects(new LocalLedgerStore({indexedDB:null,storage:broken}).request('data'),/损坏/);assert.equal(broken.map.get('yibi.personal.snapshot.v1'),'BROKEN');
 const storage=new MemoryStorage(),store=new LocalLedgerStore({indexedDB:null,storage});await store.request('entries','PUT',entry);
 await assert.rejects(store.request('restore','POST',{entries:[{...entry,amount:123},{...entry,id:'not-valid'}]}));assert.equal((await store.request('data')).entries[0].amount,200000);
 await store.request('restore','POST',{entries:[{...entry,amount:321}]});assert.equal((await store.request('data')).entries.length,1);assert.equal((await store.request('data')).entries[0].amount,321);
});

test('已有备用本地账本不会因浏览器重新支持 IndexedDB 而被切换为空账本',async()=>{const storage=new MemoryStorage(),first=new LocalLedgerStore({indexedDB:null,storage});await first.request('entries','PUT',entry);const later=new LocalLedgerStore({indexedDB:{open(){throw Error('must not switch');}},storage});assert.equal((await later.request('data')).entries[0].amount,200000);assert.equal(later.kind,'localStorage');});
