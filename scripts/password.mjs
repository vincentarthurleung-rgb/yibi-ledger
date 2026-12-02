import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {createInterface} from 'node:readline/promises';
const rl=createInterface({input:process.stdin,output:process.stdout});
console.log('在本机运行。输入会显示在终端，请避免旁人查看。');
const password=await rl.question('设置账本密码（至少 12 位）：');rl.close();
if(password.length<12) throw Error('密码至少 12 位');
const salt=randomBytes(16).toString('hex');
console.log('\n将下面的整行作为 Cloudflare Secret LEDGER_PASSWORD_HASH 的值：');
console.log(salt+':'+pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex'));
