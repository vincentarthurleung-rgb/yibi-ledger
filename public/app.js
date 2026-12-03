import {calculateLedger,ledgerDate} from './monthly-ledger.js';
import {editAmount,amountInCents} from './quick-entry.js';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const cats={expense:['餐饮','购物','交通','学习','娱乐','居住','医疗','其他'],income:['生活费','工资','兼职','奖学金','红包','其他']};
const icons={'餐饮':'🍜','购物':'🛍','交通':'🚇','学习':'📚','娱乐':'🎮','居住':'🏠','医疗':'💊','其他':'☕','生活费':'🌱','工资':'💼','兼职':'💻','奖学金':'🎓','红包':'🧧'};
let entries=[],budget=0,filter='all',entryType='expense',category='餐饮',editing=null,busy=false;
const money=n=>new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY'}).format(n/100);
const today=()=>ledgerDate();
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function toast(t){$('#toast').textContent=t;$('#toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').hidden=true,3500);}
async function api(path,method='GET',body){
  let r;try{r=await fetch('/api/'+path,{method,headers:body!==undefined?{'Content-Type':'application/json'}:{},body:body!==undefined?JSON.stringify(body):undefined,cache:'no-store'});}catch{throw Error('网络连接失败，请检查网络后重试。');}
  const b=await r.json().catch(()=>({error:'服务器返回异常，请重试'}));
  if(!r.ok){if(r.status===401){$('#app').hidden=true;$('#login').hidden=false;entries=[];$$('dialog[open]').forEach(d=>d.close());}throw Error(b.error||'操作失败');}return b;
}
async function refresh(){
 $('#sync').textContent='正在同步…';let data;
 try{data=await api('data');}catch(e){$('#sync').textContent='同步失败，点击重试';throw e;}
 entries=data.entries;budget=data.budget;$('#login').hidden=true;$('#app').hidden=false;$('#sync').textContent='☁ 已与云端同步';
 renderSafely();
}
function renderSafely(){
 try{render();return true;}catch(error){console.error('Ledger display failed',error);toast('账单数据已保留，页面显示出错，请重新打开账本。');return false;}
}

const monthEntries=()=>entries.filter(e=>e.date.startsWith($('#month').value));
function render(){
  renderQuickSummary();
  const all=monthEntries(),expense=all.filter(e=>e.type==='expense').reduce((s,e)=>s+e.amount,0),income=all.filter(e=>e.type==='income').reduce((s,e)=>s+e.amount,0);
  $('#expense').textContent=money(expense);$('#income').textContent=money(income);$('#balance').textContent=money(income-expense);$('#count').textContent=`已记录 ${all.length} 笔账单`;
  $('#budget-text').textContent=budget?`${expense>budget?'已超预算':'预算剩余'} ${money(Math.abs(budget-expense))} · 预算 ${money(budget)}`:'设置预算，让花销心中有数';$('#budget-progress').style.width=(budget?Math.min(100,expense/budget*100):0)+'%';$('#budget-progress').style.background=expense>budget?'#ffcc9b':'#a8e4c7';
  const term=$('#search').value.trim().toLowerCase(), cat=$('#category-filter').value;
  const found=all.filter(e=>(filter==='all'||e.type===filter)&&(!cat||e.category===cat)&&`${e.category} ${e.note}`.toLowerCase().includes(term));
  $('#result-count').textContent=`${found.length} 笔`;
  if(!found.length){$('#entries').innerHTML=`<div class="empty"><div class="empty-icon">▤</div><h2>${all.length?'没有找到对应的账单':'这个月，故事还没开始'}</h2><p>${all.length?'试试调整筛选条件，或换个关键词。':'一顿好吃的饭，一次期待的出行。<br>从第一笔记录开始，留意生活的小细节。'}</p>${all.length?'':'<button class="primary" id="empty-add">＋ 记下第一笔</button>'}</div>`;$('#empty-add')?.addEventListener('click',goQuick);}
  else{const groups=new Map();for(const entry of found){if(!groups.has(entry.date))groups.set(entry.date,[]);groups.get(entry.date).push(entry);}$('#entries').innerHTML=[...groups].map(([date,rows])=>{const exp=rows.filter(e=>e.type==='expense').reduce((s,e)=>s+e.amount,0),inc=rows.filter(e=>e.type==='income').reduce((s,e)=>s+e.amount,0);return `<div class="day-heading"><span>${esc(date)} ${['周日','周一','周二','周三','周四','周五','周六'][new Date(date+'T12:00:00').getDay()]}</span><span>${exp?'支 '+money(exp):''} ${inc?'收 '+money(inc):''}</span></div><div class="day-list">${rows.map(e=>`<button class="entry-row" data-id="${esc(e.id)}" aria-label="编辑 ${esc(e.category)} ${esc(money(e.amount))}"><span class="category-icon">${icons[e.category]||'☕'}</span><span class="entry-info"><strong>${esc(e.category)}</strong><small>${esc(e.note||'简单记一笔')}</small></span><span class="entry-amount ${e.type==='income'?'income':''}">${e.type==='income'?'+':'−'}${money(e.amount)}</span></button>`).join('')}</div>`;}).join('');$$('.entry-row').forEach(b=>b.onclick=()=>openEntry(entries.find(e=>e.id===b.dataset.id)));}
  const totals=cats.expense.map(cat=>({cat,total:all.filter(e=>e.type==='expense'&&e.category===cat).reduce((s,e)=>s+e.amount,0)})).filter(x=>x.total).sort((a,b)=>b.total-a.total);
  $('#category-stats').innerHTML=totals.length?totals.map(x=>`<div class="stat-row"><div class="stat-label"><span>${icons[x.cat]} ${x.cat}</span><span>${money(x.total)} · ${(x.total/expense*100).toFixed(1)}%</span></div><div class="stat-track"><i style="width:${x.total/expense*100}%"></i></div></div>`).join(''):'<p class="muted">本月还没有支出，记账后就能看到分类统计。</p>';
  const [y,m]=$('#month').value.split('-').map(Number);const elapsed=$('#month').value===today().slice(0,7)?new Date().getDate():new Date(y,m,0).getDate();
  $('#summary').innerHTML=`<p>总支出 <strong>${money(expense)}</strong>，总收入 <strong>${money(income)}</strong>。<br>日均支出 <strong>${money(Math.round(expense/elapsed))}</strong>。${totals.length?`<br>支出最多的分类是 <strong>${totals[0].cat}</strong>。`:''}</p>`;
}
function setType(type,keep=false){entryType=type;if(!keep)category=cats[type][0];$$('#entry-type button').forEach(b=>b.classList.toggle('selected',b.dataset.type===type));renderCats();}
function renderCats(){$('#categories').innerHTML=cats[entryType].map(c=>`<button type="button" data-cat="${c}" class="${category===c?'selected':''}"><span>${icons[c]}</span>${c}</button>`).join('');$$('[data-cat]').forEach(b=>b.onclick=()=>{category=b.dataset.cat;renderCats();});}
function openEntry(e){editing=e?.id||crypto.randomUUID();$('#entry-form').reset();$('#entry-error').textContent='';$('#edit-title').textContent=e?'编辑记录':'记一笔';$('#delete').hidden=!e;category=e?.category||'餐饮';setType(e?.type||'expense',!!e);$('#amount').value=e?(e.amount/100).toFixed(2):'';$('#date').value=e?.date||today();$('#note').value=e?.note||'';$('#entry-dialog').showModal();}
$('#month').value=today().slice(0,7);$('#month').onchange=()=>{if(!$('#month').value)$('#month').value=today().slice(0,7);render();};
function moveMonth(delta){const [y,m]=$('#month').value.split('-').map(Number),d=new Date(y,m-1+delta,1);$('#month').value=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;render();}
$('#prev-month').onclick=()=>moveMonth(-1);$('#next-month').onclick=()=>moveMonth(1);
$('#category-filter').innerHTML='<option value="">全部分类</option>'+[...new Set(Object.values(cats).flat())].map(c=>`<option>${c}</option>`).join('');
$('#category-filter').onchange=render;$('#search').oninput=render;$$('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;$$('[data-filter]').forEach(x=>x.classList.toggle('selected',x===b));render();});
function switchTab(tab){
  document.body.dataset.view=tab;
  $$('[data-tab]').forEach(x=>x.classList.toggle('active',x.dataset.tab===tab));
  ['quick','bills','stats','settings'].forEach(t=>$('#'+t+'-view').hidden=t!==tab);
  $('#page-title').textContent={quick:'一笔',bills:'我的账单',stats:'收支统计',settings:'账本设置'}[tab];
}
$$('[data-tab]').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));
function goQuick(){switchTab('quick');window.scrollTo({top:0,behavior:'instant'});}
$('#add-top').onclick=goQuick;
$$('[data-close]').forEach(b=>b.onclick=()=>$('#'+b.dataset.close).close());$$('[data-type]').forEach(b=>b.onclick=()=>setType(b.dataset.type));
$('#entry-form').onsubmit=async ev=>{ev.preventDefault();if(busy)return;busy=true;$('#save').disabled=true;$('#save').textContent='正在保存…';$('#entry-error').textContent='';const id=editing;const record={id,type:entryType,amount:Math.round(Number($('#amount').value)*100),category,date:$('#date').value,note:$('#note').value.trim()};try{await api('entries','PUT',record);await refresh();$('#entry-dialog').close();toast('这笔记录已保存到云端');}catch(e){$('#entry-error').textContent=e.message;}finally{busy=false;$('#save').disabled=false;$('#save').textContent='保存这笔记录';}};
$('#delete').onclick=async()=>{if(busy||!confirm('确定删除这笔记录？此操作无法撤销。'))return;busy=true;try{await api('entries/'+editing,'DELETE',{});await refresh();$('#entry-dialog').close();toast('记录已删除');}catch(e){$('#entry-error').textContent=e.message;}finally{busy=false;}};
function openBudget(){$('#budget-input').value=(budget/100).toFixed(2);$('#budget-error').textContent='';$('#budget-dialog').showModal();}$('#budget-open').onclick=openBudget;$('#budget-settings').onclick=openBudget;
$('#budget-form').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await api('budget','PUT',{amount:Math.round(Number($('#budget-input').value)*100)});await refresh();$('#budget-dialog').close();toast('预算已更新');}catch(err){$('#budget-error').textContent=err.message;}finally{b.disabled=false;}};
$('#login-form').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;$('#login-error').textContent='';try{await api('login','POST',{password:$('#password').value});$('#password').value='';await refresh();}catch(err){$('#login-error').textContent=err.message;}finally{b.disabled=false;}};
$('#logout').onclick=async()=>{try{await api('logout','POST',{});entries=[];$('#app').hidden=true;$('#login').hidden=false;toast('已退出账本');}catch(e){toast(e.message);}};
function download(name,body,type){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([body],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('#export').onclick=()=>{const safe=s=>'"'+String(s).replace(/^[=+@\-\t\r]/,"'"+'$&').replace(/"/g,'""')+'"';const rows=[['日期','收支','分类','金额（元）','备注'],...monthEntries().map(e=>[e.date,e.type==='expense'?'支出':'收入',e.category,(e.amount/100).toFixed(2),e.note])];download(`一笔账单_${$('#month').value}.csv`,'\ufeff'+rows.map(r=>r.map(safe).join(',')).join('\r\n'),'text/csv;charset=utf-8');};
$('#backup').onclick=()=>download(`一笔完整备份_${today()}.json`,JSON.stringify({format:'yibi-ledger-v1',exportedAt:new Date().toISOString(),budget,entries},null,2),'application/json');
$('#import').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>5e6)throw Error('备份文件不能超过 5MB');const data=JSON.parse(await file.text());if(data.format!=='yibi-ledger-v1'||!Array.isArray(data.entries)||data.entries.length>10000)throw Error('请选择一笔导出的备份文件（最多 10000 条）');for(const r of data.entries){if(!/^[a-f0-9-]{36}$/i.test(r.id)||!cats[r.type]?.includes(r.category)||!Number.isSafeInteger(r.amount)||r.amount<=0||r.amount>999999999||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||new Date(r.date+'T12:00:00Z').toISOString().slice(0,10)!==r.date||typeof r.note!=='string'||r.note.length>200)throw Error('备份包含无效记录，未开始导入');}if(!confirm(`将合并 ${data.entries.length} 条记录；同一编号会覆盖。是否继续？`))return;$('#sync').textContent='正在导入，请勿关闭页面…';for(const r of data.entries)await api('entries','PUT',r);await refresh();toast('账单导入完成（预算保留当前设置）');}catch(err){toast('导入未完成：'+err.message);await refresh().catch(()=>{});}finally{e.target.value='';}};
$('#sync').onclick=()=>refresh().catch(e=>toast(e.message));window.addEventListener('online',()=>{if(!$('#app').hidden)refresh().catch(e=>toast(e.message));});window.addEventListener('offline',()=>$('#sync').textContent='网络已断开，联网后重试');
let quickType='expense',quickCategory='餐饮',quickValue='',quickId=crypto.randomUUID(),quickBusy=false,quickDate='',quickNote='';
const quickChoices={expense:'餐饮',income:'生活费'};
function updateTodayDate(){
 const date=today(),parts=date.split('-');
 const weekday='日一二三四五六'[new Date(date+'T00:00:00Z').getUTCDay()];
 $('#today-date').dateTime=date;
 $('#today-date').textContent=Number(parts[1])+'月'+Number(parts[2])+'日 · 周'+weekday;
}
function renderQuickSummary(){
 updateTodayDate();
 const account=calculateLedger(entries,today());
 $('#quick-today').textContent='今天支出 '+money(account.todayExpense);
 $('#monthly-balance').textContent=money(account.balance);
 $('#monthly-balance').classList.toggle('overdrawn',account.balance<0);
 $('#daily-allowance').textContent=money(account.allowance);
 $('#daily-label').textContent='日均可用 · '+account.remainingDays+'天';
 $('#saved-money').textContent=money(account.savings);
 $('#saved-label').textContent=account.savingsShortfall?'存钱 · 有缺口':'存钱';
 $('#savings-total').textContent=money(account.savings);
 $('#savings-shortfall').hidden=!account.savingsShortfall;
 $('#savings-shortfall').textContent='历史收支缺口 '+money(account.savingsShortfall);
 $('#savings-period').textContent='已结算 '+account.settlements.length+' 个月 · 截至 '+account.month;
 $('#savings-history').innerHTML=account.settlements.length?account.settlements.map(row=>`<div class="settlement-row"><div><strong>${esc(row.month)}</strong><small>收入 ${money(row.income)} · 支出 ${money(row.expense)}</small></div><span class="${row.net<0?'overdrawn':'income'}">${row.net<0?'抵扣 ':'存入 '}${money(Math.abs(row.net))}</span></div>`).join(''):'<p class="muted">月底有结余，下个月会自动计入这里。</p>';
 $('#allowance-explanation').textContent='本月余额 '+money(account.balance)+' ÷ 剩余 '+account.remainingDays+' 天（含今天）'+(account.balance<0?'；当前已超支，可用额度为 0。':'。');
}
$('#savings-open').onclick=()=>{renderQuickSummary();$('#savings-dialog').showModal();};

function renderQuickCategories(){
 $('#quick-categories').innerHTML=cats[quickType].map(c=>`<button type="button" data-quick-category="${c}" aria-pressed="${c===quickCategory}" class="${c===quickCategory?'selected':''}"><span>${icons[c]}</span>${c}</button>`).join('');
 $$('[data-quick-category]').forEach(b=>b.onclick=()=>{if(quickBusy)return;quickCategory=b.dataset.quickCategory;quickChoices[quickType]=quickCategory;renderQuickCategories();});
 $('#quick-category-label').textContent=quickCategory;
}
function renderQuickAmount(){
 $('#quick-amount').value=quickValue;
 $('#quick-save').disabled=quickBusy||!amountInCents(quickValue);
 $('#quick-error').hidden=true;
}
$$('[data-quick-type]').forEach(b=>b.onclick=()=>{
 if(quickBusy)return;quickType=b.dataset.quickType;quickCategory=quickChoices[quickType];
 $$('[data-quick-type]').forEach(x=>{x.classList.toggle('selected',x===b);x.setAttribute('aria-pressed',String(x===b));});renderQuickCategories();
});
function pressAmount(key){if(quickBusy)return;quickValue=editAmount(quickValue,key);renderQuickAmount();}
$$('[data-key]').forEach(b=>b.onclick=()=>pressAmount(b.dataset.key));
$('#quick-amount').addEventListener('keydown',e=>{
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 if(/^[0-9.]$/.test(e.key)){e.preventDefault();pressAmount(e.key);}
 else if(e.key==='Backspace'){e.preventDefault();pressAmount('backspace');}
 else if(e.key==='Delete'||e.key==='Escape'){e.preventDefault();pressAmount('clear');}
 else if(e.key==='Enter'){e.preventDefault();if(!$('#quick-save').disabled)$('#quick-form').requestSubmit();}
});
function updateQuickOptions(){
 $('#quick-options-open').textContent=(quickDate&&quickDate!==today()?quickDate:'今天')+' · '+(quickNote||'添加备注');
}
$('#quick-options-open').onclick=()=>{
 if(quickBusy)return;$('#quick-date').value=quickDate||today();$('#quick-note').value=quickNote;$('#quick-options-dialog').showModal();
};
$('#quick-options-form').onsubmit=e=>{e.preventDefault();quickDate=$('#quick-date').value;quickNote=$('#quick-note').value.trim();updateQuickOptions();$('#quick-options-dialog').close();};
$('#quick-form').onsubmit=async e=>{
 e.preventDefault();const amount=amountInCents(quickValue);if(quickBusy||!amount)return;
 quickBusy=true;$('#quick-save').disabled=true;$('#quick-save').textContent='保存中';$('#quick-error').hidden=true;
 $$('#quick-form button').forEach(b=>b.disabled=true);
 let committed=false;
 try{
  const now=new Date().toISOString();const record={id:quickId,type:quickType,amount,category:quickCategory,date:quickDate||today(),note:quickNote,created_at:now,updated_at:now};
  await api('entries','PUT',record);committed=true;
  // Rotate the draft immediately after the durable write, before any rendering.
  quickId=crypto.randomUUID();quickValue='';quickDate='';quickNote='';
  entries=entries.filter(x=>x.id!==record.id);entries.push(record);entries.sort((a,b)=>b.date.localeCompare(a.date)||b.created_at.localeCompare(a.created_at));
  updateQuickOptions();const rendered=renderSafely();
  $('#quick-feedback').textContent='已保存 '+record.category+' '+money(record.amount);$('#sync').textContent='☁ 已保存到云端';
  if(!rendered)toast('记录已保存，显示更新失败。重新打开账本可读取已保存的记录。');
 }catch(err){
  if(committed){$('#quick-feedback').textContent='记录已保存';toast('记录已保存，页面更新失败，请重新打开账本。');}
  else{$('#quick-error').textContent=err.message;$('#quick-error').hidden=false;$('#quick-feedback').textContent='未确认保存，可重试';toast('未保存：'+err.message);}
 }
 finally{
  quickBusy=false;$$('#quick-form button').forEach(b=>b.disabled=false);$('#quick-save').innerHTML='保存<br><small>记一笔</small>';
  $('#quick-save').disabled=!amountInCents(quickValue);$('#quick-amount').value=quickValue;
 }
};

let renderedDay=today();
function refreshCalendar(){
 const day=today();
 if(day!==renderedDay){renderedDay=day;updateTodayDate();updateQuickOptions();if(!$('#app').hidden)renderSafely();}
}
setInterval(refreshCalendar,30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshCalendar();});
updateTodayDate();renderQuickCategories();renderQuickAmount();
refresh().catch(e=>{if(e.message!=='请先登录账本')$('#login-error').textContent=e.message;});
