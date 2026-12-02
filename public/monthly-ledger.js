// One calendar and one calculation for both the Worker and the page.
// Settlements are derived from the authoritative entries: no duplicate transfers on refresh.
export function ledgerDate(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const get=type=>parts.find(p=>p.type===type).value;
 return `${get('year')}-${get('month')}-${get('day')}`;
}
export function calculateLedger(entries,asOf=ledgerDate()){
 const month=asOf.slice(0,7),[year,monthNumber,day]=asOf.split('-').map(Number);
 const end=new Date(0);end.setUTCFullYear(year,monthNumber,0);
 const remainingDays=end.getUTCDate()-day+1;
 const months=new Map();let todayExpense=0;
 for(const entry of entries){
  // Future-dated entries become available on their recorded calendar date.
  if(entry.date>asOf)continue;
  const key=entry.date.slice(0,7);
  const row=months.get(key)||{month:key,income:0,expense:0};
  row[entry.type==='income'?'income':'expense']+=entry.amount;months.set(key,row);
  if(entry.date===asOf&&entry.type==='expense')todayExpense+=entry.amount;
 }
 let savingsNet=0;
 const settlements=[...months.values()].filter(row=>row.month<month).sort((a,b)=>a.month.localeCompare(b.month)).map(row=>{
  const net=row.income-row.expense;savingsNet+=net;
  return {...row,net,savingsAfter:Math.max(0,savingsNet),shortfallAfter:Math.max(0,-savingsNet)};
 }).reverse();
 const current=months.get(month)||{month,income:0,expense:0};
 const balance=current.income-current.expense;
 return {asOf,month,remainingDays,income:current.income,expense:current.expense,todayExpense,balance,allowance:Math.floor(Math.max(0,balance)/remainingDays),savings:Math.max(0,savingsNet),savingsShortfall:Math.max(0,-savingsNet),settlements};
}
