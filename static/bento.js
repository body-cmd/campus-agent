const el = id => document.getElementById(id);
const node = (tag, text) => Object.assign(document.createElement(tag), {textContent: text});

function renderMonth(data, offset) {
  const date = new Date(data.today + 'T00:00:00Z');
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + offset);
  const prefix = date.toISOString().slice(0, 7);
  el('month').textContent = prefix.replace('-', ' 年 ') + ' 月';
  const cells = Array.from('一二三四五六日', d => node('small', d));
  const notes = [];
  const pad = (date.getUTCDay() + 6) % 7;
  for (let i = 0; i < pad; i++) cells.push(node('span', ''));
  while (date.toISOString().startsWith(prefix)) {
    const key = date.toISOString().slice(0, 10);
    const cell = node('span', date.getUTCDate());
    if (key === data.today) cell.setAttribute('aria-current', 'date');
    if (data.events[key]) {
      cell.className = 'marked';
      notes.push(date.getUTCDate() + '日 ' + data.events[key]);
    }
    cells.push(cell);
    date.setUTCDate(date.getUTCDate() + 1);
  }
  el('days').replaceChildren(...cells);
  el('dates').textContent = notes.join(' · ') || '本月暂无已核实节点';
}

function split() {
  const amount = el('amount').value.trim();
  const count = Number(el('people').value);
  const out = el('share');
  if (!amount || !el('people').value) {
    out.textContent = '输入金额和人数，自动分摊';
    return;
  }
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(amount) || +amount <= 0 ||
      !Number.isSafeInteger(count) || count < 1 || count > 9999) {
    out.textContent = '金额须为正数，最多两位小数，人数为 1–9999 的整数';
    return;
  }
  const cents = Math.round(Number(amount) * 100);
  const base = Math.floor(cents / count);
  const extra = cents % count;
  const pay = n => '¥' + (n / 100).toFixed(2);
  out.textContent = extra ? extra + ' 人各付 ' + pay(base + 1) + '，其余各付 ' + pay(base)
    : '每人 ' + pay(base);
}

export function mountBento(choice, enter) {
  const questions = ['图书馆几点开门？', '学校官网在哪里？', '这学期的校历在哪？', '图书馆周末几点闭馆？', '馆藏怎么查？'];
  el('popular').replaceChildren(...questions.map(q => {
    const button = node('button', q);
    button.onclick = () => enter(q);
    return button;
  }));
  el('amount').oninput = el('people').oninput = split;
  split();
  let offset = 0;
  let request;
  async function load() {
    request?.abort();
    request = new AbortController();
    try {
      const r = await fetch('/campus/dashboard/' + encodeURIComponent(choice.value), {signal: request.signal});
      if (!r.ok) throw Error();
      const data = await r.json();
      renderMonth(data, offset);
      for (const [id, step] of [['prev-month', -1], ['next-month', 1]]) {
        el(id).onclick = () => renderMonth(data, offset += step);
      }
      const next = data.remaining;
      el('until').textContent = next ? '距' + next.name + '还有' : '校历倒计时';
      el('remaining').textContent = next ? next.days + ' 天 ' + next.hours + ' 小时' : '暂无已核实节点';
      el('event-date').textContent = next ? next.date + ' · 北京时间零点' : '';
      el('clock').textContent = '北京时间 ' + data.clock;
      const list = el('hours');
      list.replaceChildren();
      for (const item of data.libraries) {
        const line = node('div', item.label);
        line.append(node('strong', item.active ? '开放中' : '已闭馆'), node('time', item.span));
        list.append(line);
      }
      if (!list.childElementCount) list.textContent = '暂无核实的开放时间';
      for (const [id, url] of [['event-link', data.source], ['hours-link', data.hours_url]]) {
        el(id).hidden = !url;
        if (url) el(id).href = url;
      }
      el('board').classList.remove('waiting');
    } catch (error) {
      if (error.name === 'AbortError') return;
      el('board').classList.add('waiting');
      el('board-state').textContent = '校历和时段暂不可用，点击重试';
    }
  }
  function change() {
    offset = 0;
    el('board').classList.add('waiting');
    el('board-state').textContent = '正在读取校历与时段…';
    load();
  }
  choice.addEventListener('change', change);
  el('board-state').onclick = change;
  change();
  const timer = setInterval(() => {
    if (el('entry').hidden) clearInterval(timer);
    else load();
  }, 30000);
}
