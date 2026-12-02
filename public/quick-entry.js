// Work in decimal strings until validation, then store integer cents.
export function editAmount(value,key){
 if(key==='clear')return '';
 if(key==='backspace')return value.slice(0,-1);
 if(!/^(?:[0-9]|00|\.)$/.test(key))return value;
 if(key==='.')return value.includes('.')?value:(value||'0')+'.';
 const candidate=(value+key).replace(/^0+(?=\d)/,'');
 const [whole,fraction='']=candidate.split('.');
 if(whole.length>7||fraction.length>2)return value;
 return candidate;
}
export function amountInCents(value){
 if(!/^\d{1,7}(?:\.\d{0,2})?$/.test(value))return 0;
 const [whole,fraction='']=value.split('.');
 const amount=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 return Number.isSafeInteger(amount)&&amount>0&&amount<=999999999?amount:0;
}
