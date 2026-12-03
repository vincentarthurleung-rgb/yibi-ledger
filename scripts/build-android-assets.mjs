import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const base=resolve(root,'release/android-base.html');
execFileSync(process.execPath,[resolve(root,'scripts/build-local.mjs'),base],{stdio:'inherit'});
let html=readFileSync(base,'utf8');
const from='const localLedger=new LocalLedgerStore();let localReady=false;';
if(!html.includes(from))throw Error('Local store adapter changed');
html=html.replace(from,`const localLedger={async request(path,method='GET',body){const result=JSON.parse(YibiNative.request(path,method,JSON.stringify(body??{})));if(!result.ok)throw Error(result.error||'本机保存失败');return result.data;}};let localReady=false;`);
let a=html.indexOf('function download('),b=html.indexOf("$('#export').onclick",a);
html=html.slice(0,a)+"function download(name,body,type){YibiNative.exportFile(name,body,type);}\n"+html.slice(b);
a=html.indexOf("$('#import').onchange");b=html.indexOf("$('#sync').onclick",a);
if(a<0||b<0)throw Error('Backup import source changed');
html=html.slice(0,a)+`window.yibiReceiveBackup=async text=>{
 try{
 const data=JSON.parse(text);if(data.format!=='yibi-ledger-v1'||!Array.isArray(data.entries)||data.entries.length>10000)throw Error('请选择一笔导出的备份文件');
 for(const entry of data.entries)validateLocalEntry(entry);
 if(!confirm('将合并 '+data.entries.length+' 条账单，相同编号的账单会更新。是否继续？'))return;
 await api('restore','POST',{entries:data.entries});await refresh();toast('账单已恢复到本机');
 }catch(error){toast('导入未完成：'+error.message);}
};
$('#native-import').onclick=()=>YibiNative.pickBackup();
`+html.slice(b);
html=html.replace('<label class="button" for="import">选择文件</label><input type="file" id="import" accept="application/json" hidden>','<button id="native-import" type="button">选择备份文件</button>');
html=html.replaceAll('一笔 · 个人离线版','一笔 · 本地应用版').replaceAll('个人离线版','本地应用版');
html=html.replace('账单保存在当前浏览器的数据区，不在这个 HTML 文件里。请固定使用同一浏览器和同一份文件。','账单保存在这个应用的 SQLite 数据库里，不使用浏览器存储，也不会上传。');
html=html.replace('清理浏览器数据、卸载浏览器、无痕浏览或更换手机可能导致记录丢失。请定期下载完整备份，换设备时用“导入备份”恢复。','清理浏览器不影响账单。卸载本应用、清理本应用数据或兼容运行环境数据前，请先导出备份到手机文件夹。换设备后使用“导入备份”恢复。');
const version=readFileSync(resolve(root,'android/app/build.gradle'),'utf8').match(/versionName '([^']+)'/)[1];
html=html.replace('<h2>本机保存</h2>','<h2>本机保存</h2><p class="muted">一笔离线版 '+version+'</p>');
const output=resolve(root,'android/app/src/main/assets/index.html');mkdirSync(dirname(output),{recursive:true});writeFileSync(output,html);
console.log(JSON.stringify({output,bytes:Buffer.byteLength(html),storage:'native SQLite',internetPermission:false}));
