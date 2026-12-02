import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateLedger,ledgerDate} from '../public/monthly-ledger.js';
const row=(date,type,amount)=>({date,type,amount});
test('新月余额从零开始，历史结余独立计入存钱，重复计算不会重复转入',()=>{
 const entries=[row('2026-11-02','income',100000),row('2026-11-20','expense',30000)];
 const a=calculateLedger(entries,'2026-12-01');assert.equal(a.savings,70000);assert.equal(a.balance,0);assert.equal(a.allowance,0);assert.equal(a.remainingDays,31);assert.equal(a.settlements.length,1);assert.deepEqual(a,calculateLedger(entries,'2026-12-01'));assert.equal(entries.length,2);
});
test('本月收入加余额，支出扣余额，日均额度按剩余天数含今天并向下取分',()=>{
 const entries=[row('2026-12-01','income',100000),row('2026-12-02','expense',10001)];
 const a=calculateLedger(entries,'2026-12-02');assert.equal(a.income,100000);assert.equal(a.expense,10001);assert.equal(a.balance,89999);assert.equal(a.remainingDays,30);assert.equal(a.allowance,2999);assert.equal(a.savings,0);assert.equal(a.todayExpense,10001);
});
test('月底到次月：结余只进入存钱，新月收入不重复算入存钱',()=>{
 const entries=[row('2026-12-01','income',100000),row('2026-12-31','expense',25000),row('2027-01-01','income',10000)];
 const before=calculateLedger(entries,'2026-12-31'),after=calculateLedger(entries,'2027-01-01');assert.equal(before.balance,75000);assert.equal(before.allowance,75000);assert.equal(before.savings,0);assert.equal(after.balance,10000);assert.equal(after.savings,75000);assert.equal(after.remainingDays,31);
});
test('历史账单修改删除会重算，跳过空白月份，未来收入不提前使用',()=>{
 const entries=[row('2026-10-01','income',50000),row('2026-12-03','income',90000),row('2027-01-01','income',80000)];
 assert.equal(calculateLedger(entries,'2026-12-02').balance,0);assert.equal(calculateLedger(entries,'2026-12-03').balance,90000);
 const adjusted=[...entries,row('2026-10-03','expense',10000)];assert.equal(calculateLedger(adjusted,'2026-12-02').savings,40000);assert.equal(calculateLedger(entries.slice(1),'2026-12-02').savings,0);
});
test('超支不会显示可用额度；历史超支抵扣存钱，不足单列缺口',()=>{
 const a=calculateLedger([row('2026-10-01','income',10000),row('2026-11-01','expense',12000),row('2026-12-01','expense',300)],'2026-12-02');assert.equal(a.savings,0);assert.equal(a.savingsShortfall,2000);assert.equal(a.balance,-300);assert.equal(a.allowance,0);assert.equal(a.settlements[0].net,-12000);
});
test('闰年、月末与北京时间跨月边界',()=>{
 assert.equal(calculateLedger([],'2028-02-28').remainingDays,2);assert.equal(calculateLedger([],'2028-02-29').remainingDays,1);assert.equal(calculateLedger([],'2027-02-28').remainingDays,1);
 assert.equal(ledgerDate(new Date('2026-12-31T15:59:59Z')),'2026-12-31');assert.equal(ledgerDate(new Date('2026-12-31T16:00:00Z')),'2027-01-01');
});
