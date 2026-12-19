import test from 'node:test';
import assert from 'node:assert/strict';
import {budgetFor,cents,splitBill,daysUntil,datesCalendar,finalScore,lifeReply,exampleAwards,pendingAwards} from '../static/life-tools.js';

test('budget uses cents and selected month only',()=>{
  const rows = ['2026-12-01','2026-12-31','2027-01-01'].map(day=>({day,amount:cents('0.15'),category:2}));
  assert.deepEqual(budgetFor(rows,'2026-12',20),{spent:30,left:-10,totals:[[2,30]]});
  assert.equal(budgetFor(rows,'2027-01').left,null);
  for (const value of ['1e4','-2','0.001','NaN','1,500']) assert.throws(()=>cents(value));
});
test('each share and all transfers balance to the cent',()=>{
  for (const source of ['A 80\nB 20\nC 0','A 0.01\nB 0\nC 0','A 33\nB 0\nC 24.1\nD 66','A 0\nB 0']) {
    const {total,shares,transfers} = splitBill(source);
    assert.equal(shares.reduce((sum,p)=>sum+p.share,0),total);
    const paid = new Map(shares.map(p=>[p.name,p.paid]));
    for(const {from,to,amount} of transfers){
      paid.set(from,paid.get(from)+amount);
      paid.set(to,paid.get(to)-amount);
    }
    for(const p of shares) assert.equal(paid.get(p.name),p.share);
  }
  assert.throws(()=>splitBill('A 10\nA 20'));
  assert.throws(()=>splitBill('A 10'));
  assert.equal(lifeReply('平摊 100 元 3 人'),'1 人各付 33.34 元，2 人各付 33.33 元。');
  assert.equal(lifeReply('AA 99元3人'),'每人 33.00 元。');
  assert.equal(lifeReply('怎么申请实习？'),null);
});
test('countdown handles leap days and calendar escapes user text',()=>{
  assert.equal(daysUntil('2028-03-01','2028-02-28'),2);
  assert.equal(daysUntil('2026-12-31','2027-01-01'),-1);
  assert.throws(()=>daysUntil('2026-02-29'));
  const result = datesCalendar([{day:'2028-02-29',title:'期末\nTEST:123',id:'12'}]);
  assert.ok(result.includes('DTSTART;VALUE=DATE:20280229'));
  assert.ok(result.includes('SUMMARY:期末\\nTEST:123'));
});
test('minimum grade rounds up and marks unreachable scores',()=>{
  assert.equal(finalScore(85,60,80),77);
  assert.equal(finalScore(100,10,60),0);
  assert.ok(finalScore(0,30,90)>100);
});

test('chat uses the active school and skips past dates and closed applications',()=>{
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const data = {
    limits:{'2027-01':10000}, expenses:[{day:'2027-01-01',amount:100,category:0}],
    exams:[{day:'2027-01-01',title:'历史'},{day:'2027-01-03',title:'数学'}],
    jobs:[{day:'2027-01-03',title:'测试',stage:4},{day:'2027-01-05',title:'设计',stage:3}],
  };
  try {
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
      getItem:key=>key==='campus-agent:life:v1:pku' ? JSON.stringify(data) : null,
    }});
    const ask = message=>lifeReply(message,'pku','2027-01-02');
    assert.match(ask('这个月花了多少钱？'),/剩余预算 99\.00/);
    assert.equal(ask('最近有什么考试'),'2027-01-03 · 数学');
    assert.equal(ask('最近有哪些实习要跟进'),'2027-01-05 · 设计');
    assert.match(ask('奖学金截止日期'),/暂无/);
    data.awards = [
      {day:'2027-01-01',title:'过期',stage:0,documents:[]},
      {day:'2027-01-04',title:'已提交',stage:1,documents:[]},
      {day:'2027-01-08',title:'Exchange',stage:0,documents:[{name:'CV',done:true},{name:'Transcript',done:false}]},
      {day:'2027-01-02',title:'Merit',stage:0,documents:[]},
    ];
    const deadlines = '2027-01-02 · Merit\n2027-01-08 · Exchange · Transcript';
    assert.equal(ask('最近有哪些奖学金快截止了？'),deadlines);
    assert.equal(ask('Scholarship deadlines?'),deadlines);
    assert.match(lifeReply('Scholarship deadlines','mit'),/No upcoming/);
    assert.match(lifeReply('最近有什么考试','mit'),/还没有本机记录/);
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete globalThis.localStorage;
  }
});

test('example scholarships are labelled, upcoming and match the stored award shape',()=>{
  const rows = exampleAwards('2026-12-20',(cn,en)=>en);
  assert.equal(rows.length,3);
  assert.ok(rows.every(row=>row.title.startsWith('Example · ')));
  assert.equal(new Set(rows.map(row=>row.id)).size,3);
  assert.deepEqual(rows.map(row=>row.day),['2027-01-19','2027-02-03','2027-02-18']);
  for (const row of rows) {
    assert.equal(row.stage,0);
    assert.equal(typeof row.funding,'string');
    assert.ok(row.documents.length && row.documents.every(doc=>typeof doc.name==='string' && doc.done===false));
  }
  assert.equal(pendingAwards(rows,'2026-12-20').length,3);
  assert.match(exampleAwards('2026-12-20',(cn)=>cn)[0].title,/^示例 · /);
});
test('empty scholarships tab explains itself and offers the example loader',async()=>{
  const {readFile} = await import('node:fs/promises');
  const script = await readFile(new URL('../static/life.js',import.meta.url),'utf8');
  assert.match(script,/if \(!data\.awards\.length\) \{[^]*load-award-examples[^]*exampleAwards\(today,t\)/);
  const html = await readFile(new URL('../static/life.html',import.meta.url),'utf8');
  assert.equal(html.match(/<form id="award">/g).length,1);
  assert.match(html,/<button type="submit" id="award-submit"/);
  assert.match(html,/<p id="award-status" role="alert">/);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(match=>match[1]);
  assert.equal(new Set(ids).size,ids.length);
});
