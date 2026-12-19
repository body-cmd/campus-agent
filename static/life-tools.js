import {studentTranslator} from './student-copy.js';
import {localDateISO, parseCalendarDate, calendarText, calendarTimestamp, serializeCalendar} from './calendar.js';

export function cents(value) {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) throw new RangeError('amount');
  return Number(match[1])*100 + Number((match[2] ?? '').padEnd(2,'0'));
}
export const decimal = amount => (amount/100).toFixed(2);

export function splitBill(source) {
  const rows = source.normalize('NFKC').trim().split(/\n+/);
  if (rows.length < 2 || rows.length > 100) throw new RangeError('count');
  const people = rows.map(line => {
    const parts = /^(.+?)\s+(\S+)$/.exec(line.trim());
    if (!parts) throw new RangeError('line');
    return {name:parts[1],paid:cents(parts[2])};
  });
  if (new Set(people.map(p=>p.name)).size !== people.length) throw new RangeError('duplicate');
  const total = people.reduce((sum,p)=>sum+p.paid,0);
  const shares = people.map((p,i)=>({...p,share:Math.floor(total/people.length)+Number(i<total%people.length)}));
  const balances = shares.map(p=>({...p,net:p.paid-p.share}));
  const receivers = balances.filter(p=>p.net>0);
  const transfers = [];
  let i = 0;
  for (const payer of balances.filter(p=>p.net<0)) {
    while (payer.net<0) {
      const receiver = receivers[i];
      const amount = Math.min(-payer.net,receiver.net);
      transfers.push({from:payer.name,to:receiver.name,amount});
      payer.net += amount;
      receiver.net -= amount;
      if (!receiver.net) i++;
    }
  }
  return {total,shares,transfers};
}

export function daysUntil(day, today = localDateISO()) {
  const target = parseCalendarDate(day);
  const origin = parseCalendarDate(today);
  if (!target || !origin) throw new RangeError('date');
  return (target-origin)/86400000;
}

export function budgetFor(items, month, limit) {
  const totals = new Map();
  let spent = 0;
  for (const row of items) {
    if (row.day.slice(0,7) !== month) continue;
    spent += row.amount;
    if (!Number.isSafeInteger(spent)) throw new RangeError('total');
    totals.set(row.category,(totals.get(row.category) ?? 0)+row.amount);
  }
  return {spent,left:limit == null ? null : limit-spent,totals:[...totals].sort((a,b)=>b[1]-a[1])};
}

export function finalScore(current, weight, target) {
  const required = target*100 - current*(100-weight);
  return Math.max(0, Math.ceil(required/weight));
}

export function datesCalendar(records) {
  const stamp = calendarTimestamp();
  return serializeCalendar(['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Campus Agent//Life//EN',
    ...records.flatMap(row=>['BEGIN:VEVENT','UID:'+row.id+'@campus-agent','DTSTAMP:'+stamp,
      'DTSTART;VALUE=DATE:'+row.day.replaceAll('-',''),'SUMMARY:'+calendarText(row.title),'END:VEVENT']),
    'END:VCALENDAR']);
}

export const lifeKey = school => 'campus-agent:life:v1:' + (school || 'personal');

export function pendingAwards(rows = [], today = localDateISO()) {
  return rows.filter(row=>row.stage===0 && row.day>=today).sort((a,b)=>a.day.localeCompare(b.day));
}

// Starter scholarships shown from the empty Scholarships tab; titles carry an Example label.
export function addDays(day,days) {
  const date = parseCalendarDate(day);
  date.setUTCDate(date.getUTCDate()+days);
  return date.toISOString().slice(0,10);
}
export function exampleAwards(from,tr = (cn,en)=>en) {
  const doc = name => ({name,done:false});
  const label = tr('示例 · ','Example · ');
  return [
    {title:label+tr('国家奖学金','National Scholarship'),day:addDays(from,30),funding:'CNY 10000',docs:[tr('成绩单','Transcript'),tr('获奖证书','Award certificates'),tr('个人陈述','Personal statement')]},
    {title:label+tr('校级优秀学生奖学金','University Merit Scholarship'),day:addDays(from,45),funding:'CNY 3000',docs:[tr('成绩单','Transcript'),tr('推荐信','Reference letter')]},
    {title:label+tr('海外交流奖学金','Study Abroad Scholarship'),day:addDays(from,60),funding:'USD 800',docs:[tr('语言成绩','Language score'),tr('研究计划','Study plan')]},
  ].map((row,index)=>({id:'example-'+index+'-'+crypto.getRandomValues(new Uint32Array(2)).join('-'),example:true,title:row.title,day:row.day,
    funding:row.funding,stage:0,documents:row.docs.map(doc)}));
}
export function lifeReply(message, school = '', today = localDateISO(), language) {
  const input = message.normalize('NFKC').replace(/[?。!]+$/, '').trim();
  const money = /^(?:我)?(?:本月|这个月)(?:生活费|预算)?(?:花了多少|还剩多少|用了多少)(?:钱|元)?$/.test(input);
  const exams = /^(?:我)?(?:最近|接下来|近期)(?:有)?(?:哪些|什么)考试$/.test(input);
  const jobs = /^(?:我)?(?:最近|接下来|近期)(?:有)?(?:哪些|什么)(?:实习|求职|投递)(?:要跟进|需要跟进|跟进)?$/.test(input);
  const awards = /^(?:我)?(?:最近|接下来|近期)?(?:有)?(?:哪些|什么)?奖学金(?:申请)?(?:快截止了?|要截止|截止日期|待提交|没提交)$/.test(input);
  const english = /^(?:upcoming |my )?scholarship deadlines?$/i.test(input);
  const translate = studentTranslator(language ?? (english ? 'en' : 'zh-CN'));
  if (money || exams || jobs || awards || english) {
    try {
      const data = JSON.parse(localStorage.getItem(lifeKey(school)) || 'null');
      if (awards || english) {
        const entries = pendingAwards(data?.awards,today).slice(0,5);
        if (!entries.length) return translate('暂无待提交的奖学金截止日。','No upcoming scholarship deadlines.');
        return entries.map(row=>[row.day,row.title,...row.documents.filter(d=>!d.done).map(d=>d.name)].join(' · ')).join('\n');
      }
      if (!data) return translate('当前工作区还没有本机记录，请先到「生活工具」添加。','No local entries. Add one in Life.');
      if (money) {
        const month = today.slice(0,7);
        const {spent,left} = budgetFor(data.expenses,month,data.limits[month]);
        const balance = left == null ? translate('尚未设置预算','No budget set') :
          (left<0 ? translate('超出预算 ','Over by ') : translate('剩余预算 ','Remaining '))+decimal(Math.abs(left));
        return translate('本月已记录支出','Total spent')+' '+decimal(spent)+' · '+balance;
      }
      const records = (exams ? data.exams : data.jobs.filter(item=>item.stage<4))
        .filter(item=>item.day>=today).sort((a,b)=>a.day.localeCompare(b.day)).slice(0,5);
      if (!records.length) return translate(exams ? '还没有记录接下来的考试。' : '当前没有待跟进的求职日期。','No upcoming dates.');
      return records.map(row=>[row.day,row.company,row.title,row.place].filter(Boolean).join(' · ')).join('\n');
    } catch {
      return translate('无法读取本机记录，请检查生活工具页。','Cannot read local records.');
    }
  }
  const split = /^(?:AA|分账|平摊)\s*(\d+(?:\.\d{1,2})?)(?:\s*元[ ,]*|[ ,]+)(\d+)\s*人$/i.exec(input);
  if (split) {
    const n = Number(split[2]);
    if (n<2 || n>100 || split[1].split('.')[0].length>9) return translate('请填写 2–100 人和有效金额。','Check amount and group size (2–100).');
    const total = cents(split[1]), share = Math.floor(total/n), extra = total%n;
    if (language && language !== 'zh-CN') {
      return translate('每人','Per person') + ' · ' + (extra ? `${extra} × CNY ${decimal(share+1)} + ${n-extra} × ` : '') + `CNY ${decimal(share)}`;
    }
    return extra ? `${extra} 人各付 ${decimal(share+1)} 元，${n-extra} 人各付 ${decimal(share)} 元。` : `每人 ${decimal(share)} 元。`;
  }
  const date = /^倒计时\s*(\d{4}-\d{2}-\d{2})$/.exec(input);
  if (date) {
    if (!parseCalendarDate(date[1])) return translate('请检查日期，例如 2027-06-01。','Check the name and date.');
    const days = daysUntil(date[1],today);
    if (language && language !== 'zh-CN') return new Intl.RelativeTimeFormat(language,{numeric:'auto'}).format(days,'day');
    return days ? (days>0 ? '还有 ' : '已过去 ') + Math.abs(days) + ' 天。' : '就是今天。';
  }
  return null;
}
