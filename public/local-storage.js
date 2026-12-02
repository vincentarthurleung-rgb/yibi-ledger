// Separate personal ledger. This module has no network operations or cloud credentials.
const LOCAL_DATABASE='yibi-personal-ledger-v1';
const LOCAL_SNAPSHOT='yibi.personal.snapshot.v1';
const LOCAL_CATEGORIES={expense:['餐饮','购物','交通','学习','娱乐','居住','医疗','其他'],income:['生活费','工资','兼职','奖学金','红包','其他']};
export function validateLocalEntry(b){
 if(!b||!/^[a-f0-9-]{36}$/i.test(b.id||'')||!LOCAL_CATEGORIES[b.type]?.includes(b.category))throw Error('记录编号或分类不正确');
 if(!Number.isSafeInteger(b.amount)||b.amount<=0||b.amount>999999999)throw Error('金额不正确');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(b.date||'')||new Date(b.date+'T12:00:00Z').toISOString().slice(0,10)!==b.date)throw Error('日期不正确');
 if(typeof b.note!=='string'||b.note.length>200)throw Error('备注最多 200 字');
 const now=new Date().toISOString();
 return {id:b.id,type:b.type,amount:b.amount,category:b.category,date:b.date,note:b.note,created_at:typeof b.created_at==='string'?b.created_at:now,updated_at:now};
}
export class LocalLedgerStore{
 constructor(options={}){this.options=options;this.ready=null;this.db=null;this.storage=null;this.kind='';}
 async init(){
  if(this.ready)return this.ready;
  this.ready=this.open().catch(error=>{this.ready=null;throw error;});return this.ready;
 }
 async open(){
  // Keep using an existing fallback ledger if IndexedDB becomes available later.
  // Switching stores silently would make the user's existing records appear missing.
  let previousStorage;try{previousStorage=Object.hasOwn(this.options,'storage')?this.options.storage:globalThis.localStorage;}catch{}
  if(previousStorage?.getItem(LOCAL_SNAPSHOT)!==null&&previousStorage){this.storage=previousStorage;this.readSnapshot();this.kind='localStorage';return;}
  let idb;try{idb=Object.hasOwn(this.options,'indexedDB')?this.options.indexedDB:globalThis.indexedDB;}catch{}
  if(idb){
   try{
    this.db=await new Promise((resolve,reject)=>{
     let finished=false;const request=idb.open(LOCAL_DATABASE,1);
     const timer=setTimeout(()=>{finished=true;reject(Error('本地数据库启动超时'));},5000);
     request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('entries'))db.createObjectStore('entries',{keyPath:'id'});if(!db.objectStoreNames.contains('settings'))db.createObjectStore('settings');};
     request.onsuccess=()=>{clearTimeout(timer);if(finished){request.result.close();return;}finished=true;resolve(request.result);};
     request.onerror=()=>{clearTimeout(timer);finished=true;reject(request.error||Error('本地数据库无法启动'));};
     request.onblocked=()=>{clearTimeout(timer);finished=true;reject(Error('请先关闭其他打开的账本页面'));};
    });
    this.kind='IndexedDB';this.db.onversionchange=()=>this.db.close();return;
   }catch(error){if(/其他打开/.test(error.message))throw error;}
  }
  try{
   this.storage=Object.hasOwn(this.options,'storage')?this.options.storage:globalThis.localStorage;
   if(!this.storage)throw Error('storage unavailable');
   // Never replace a damaged existing snapshot with an empty ledger.
   this.readSnapshot();const key=LOCAL_SNAPSHOT+'.probe';this.storage.setItem(key,'ok');if(this.storage.getItem(key)!=='ok')throw Error('storage unavailable');this.storage.removeItem(key);
   this.kind='localStorage';
  }catch(error){if(/损坏/.test(error.message))throw error;throw Error('此打开方式不允许保存本地数据。请用正常浏览器打开，勿使用聊天软件预览或无痕模式。');}
 }
 readSnapshot(){
  const value=this.storage.getItem(LOCAL_SNAPSHOT);if(value===null)return {entries:[],budget:0};
  let state;try{state=JSON.parse(value);if(!Array.isArray(state.entries)||!Number.isSafeInteger(state.budget)||state.budget<0)throw Error();for(const entry of state.entries)validateLocalEntry(entry);}catch{throw Error('本地数据损坏，已停止写入。请保留当前数据并使用备份恢复。');}
  return state;
 }
 writeSnapshot(state){try{this.storage.setItem(LOCAL_SNAPSHOT,JSON.stringify(state));}catch{throw Error('本机存储写入失败或空间不足，这次记录未保存。请先导出备份并检查浏览器存储权限。');}}
 transaction(stores,mode,work){return new Promise((resolve,reject)=>{
  let result;const tx=this.db.transaction(stores,mode);let failure;
  tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(failure||Error('本机保存失败，请检查可用空间和浏览器权限。'));tx.onerror=()=>{};
  try{work(tx,value=>{result=value;});}catch(error){failure=error;tx.abort();}
 });}
 async request(path,method='GET',body){
  await this.init();
  if(path==='data'&&method==='GET'){
   let data;
   if(this.db)data=await this.transaction(['entries','settings'],'readonly',(tx,done)=>{
    const entries=tx.objectStore('entries').getAll(),budget=tx.objectStore('settings').get('budget');
    const collect=()=>{if(entries.readyState==='done'&&budget.readyState==='done')done({entries:entries.result,budget:budget.result||0});};entries.onsuccess=collect;budget.onsuccess=collect;
   });else data=this.readSnapshot();
   return {...data,entries:data.entries.slice().sort((a,b)=>b.date.localeCompare(a.date)||(b.created_at||'').localeCompare(a.created_at||'')),storageKind:this.kind};
  }
  if(path==='entries'&&method==='PUT'){
   const record=validateLocalEntry(body);
   if(this.db)await this.transaction(['entries'],'readwrite',tx=>{
    const store=tx.objectStore('entries'),existing=store.get(record.id);existing.onsuccess=()=>store.put({...record,created_at:existing.result?.created_at||record.created_at});
   });else{const data=this.readSnapshot(),old=data.entries.find(e=>e.id===record.id);data.entries=data.entries.filter(e=>e.id!==record.id);data.entries.push({...record,created_at:old?.created_at||record.created_at});this.writeSnapshot(data);}
   return {ok:true};
  }
  if(path.startsWith('entries/')&&method==='DELETE'){
   const id=path.slice('entries/'.length);
   if(this.db)await this.transaction(['entries'],'readwrite',tx=>tx.objectStore('entries').delete(id));else{const data=this.readSnapshot();data.entries=data.entries.filter(e=>e.id!==id);this.writeSnapshot(data);}return {ok:true};
  }
  if(path==='budget'&&method==='PUT'){
   if(!Number.isSafeInteger(body?.amount)||body.amount<0||body.amount>999999999)throw Error('预算金额不正确');
   if(this.db)await this.transaction(['settings'],'readwrite',tx=>tx.objectStore('settings').put(body.amount,'budget'));else{const data=this.readSnapshot();data.budget=body.amount;this.writeSnapshot(data);}return {ok:true};
  }
  if(path==='restore'&&method==='POST'){
   if(!Array.isArray(body?.entries)||body.entries.length>10000)throw Error('备份格式不正确');const records=body.entries.map(validateLocalEntry);
   if(this.db)await this.transaction(['entries'],'readwrite',tx=>{const store=tx.objectStore('entries');for(const record of records)store.put(record);});
   else{const data=this.readSnapshot(),map=new Map(data.entries.map(e=>[e.id,e]));for(const record of records)map.set(record.id,record);data.entries=[...map.values()];this.writeSnapshot(data);}return {ok:true};
  }
  throw Error('不支持的本地操作');
 }
}
