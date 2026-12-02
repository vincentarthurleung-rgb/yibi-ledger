const form=document.querySelector('form'),result=document.querySelector('#result'),out=document.querySelector('#hash'),message=document.querySelector('#message');
form.addEventListener('submit',async e=>{
 e.preventDefault();message.textContent='';result.hidden=true;out.value='';
 const password=document.querySelector('#password'),confirm=document.querySelector('#confirm'),button=document.querySelector('#generate');
 if(password.value.length<12){message.textContent='请使用至少 12 位密码。';return;}
 if(password.value!==confirm.value){message.textContent='两次输入的密码不同。';return;}
 button.disabled=true;
 try{
 const encoder=new TextEncoder();
 const salt=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
 const key=await crypto.subtle.importKey('raw',encoder.encode(password.value),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode(salt),iterations:100000},key,256);
 out.value=salt+':'+Array.from(new Uint8Array(bits),x=>x.toString(16).padStart(2,'0')).join('');
 password.value='';confirm.value='';result.hidden=false;
 }catch{message.textContent='生成失败，请使用 HTTPS 打开此页面后重试。';}
 finally{button.disabled=false;}
});
document.querySelector('#copy').addEventListener('click',async()=>{
 try{await navigator.clipboard.writeText(out.value);message.textContent='已复制，请粘贴到 Cloudflare 的 Secret 值中。';}
 catch{out.focus();out.select();message.textContent='请长按结果框，全选并复制。';}
});