import { xlsx } from './studio-grid-export.js';

const ROWS = 100, COLS = 26, MAX_TEXT = 4096, MAX_FILE = 1_000_000;
const letter = c => String.fromCharCode(65 + c);
const address = (r, c) => letter(c) + (r + 1);
export const numeric = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
export const valid = key => /^[A-Z][1-9]\d*$/.test(key) && Number(key.slice(1)) <= ROWS;

function fail(message = '#ERROR!') {
  throw new Error(message);
}

function finite(value) {
  return Number.isFinite(value) ? value : fail('#NUM!');
}

// Recursive descent over a closed grammar. Every character must be consumed.
function formula(source, read) {
  const tokens = source.toUpperCase().match(/\d+\.?\d*(?:E[+-]?\d+)?|\.\d+(?:E[+-]?\d+)?|[A-Z]+\d*|\S/g) || [];
  if (tokens.length > 256) fail('#LIMIT!');
  if (tokens.some(token => !numeric.test(token) && !/^(?:[A-Z]+\d+|SUM|AVERAGE|[()+*/,:-])$/.test(token))) fail();
  let i = 0;
  function take(token) {
    if (tokens[i] !== token) return false;
    i++;
    return true;
  }
  const expect = token => take(token) || fail();
  const ref = key => valid(key) ? key : fail('#REF!');

  function aggregate(name) {
    expect('(');
    let sum = 0, count = 0;
    function add(value) {
      if (typeof value === 'number') {
        sum = finite(sum + value);
        count++;
      }
    }
    do {
      if (tokens[i + 1] === ':') {
        const a = ref(tokens[i++]);
        i++;
        const b = ref(tokens[i++]);
        const [top, bottom] = [Number(a.slice(1)), Number(b.slice(1))].sort((x, y) => x - y);
        const [left, right] = [a[0], b[0]].sort();
        for (let r = top; r <= bottom; r++) {
          for (let c = left.charCodeAt(0); c <= right.charCodeAt(0); c++) {
            add(read(String.fromCharCode(c) + r));
          }
        }
      } else if (/^[A-Z]+\d+$/.test(tokens[i]) && [',', ')'].includes(tokens[i + 1])) {
        add(read(ref(tokens[i++])));
      } else {
        add(expression());
      }
    } while (take(','));
    expect(')');
    if (name === 'SUM') return sum;
    return count ? sum / count : fail('#DIV/0!');
  }

  function atom() {
    if (take('-')) return -atom();
    if (take('+')) return atom();
    if (take('(')) {
      const value = expression();
      expect(')');
      return value;
    }
    const token = tokens[i++];
    if (numeric.test(token)) return finite(Number(token));
    if (token === 'SUM' || token === 'AVERAGE') return aggregate(token);
    if (/^[A-Z]+\d+$/.test(token)) {
      const value = read(ref(token));
      if (value == null) return 0;
      return typeof value === 'number' ? value : fail('#VALUE!');
    }
    fail();
  }

  function product() {
    let value = atom();
    while (tokens[i] === '*' || tokens[i] === '/') {
      const op = tokens[i++], rhs = atom();
      if (op === '/' && !rhs) fail('#DIV/0!');
      value = finite(op === '*' ? value * rhs : value / rhs);
    }
    return value;
  }

  function expression() {
    let value = product();
    while (tokens[i] === '+' || tokens[i] === '-') {
      const op = tokens[i++], rhs = product();
      value = finite(op === '+' ? value + rhs : value - rhs);
    }
    return value;
  }

  const result = expression();
  if (i !== tokens.length) fail();
  return { result, expression: tokens.join('') };
}

// Keep parsed expressions tied to their calculation snapshot, outside display data.
const parsed = new WeakMap();

export function validatedFormula(values, key, raw) {
  const entry = parsed.get(values)?.get(key);
  return entry && entry.raw === raw ? entry.expression : null;
}

export function calculate(cells) {
  const cache = new Map(), visiting = new Set(), display = {};
  const formulas = new Map();
  parsed.set(display, formulas);
  let budget = 250000;
  function read(key) {
    if (--budget < 0 || visiting.size > 100) fail('#LIMIT!');
    if (visiting.has(key)) fail('#CYCLE!');
    if (!cache.has(key)) {
      visiting.add(key);
      const raw = cells[key] ?? '';
      try {
        if (raw.startsWith('=')) {
          const { result, expression } = formula(raw.slice(1), read);
          formulas.set(key, { raw, expression });
          cache.set(key, result);
        } else {
          cache.set(key, raw.startsWith("'") ? raw.slice(1)
            : !raw.trim() ? null
            : numeric.test(raw.trim()) ? finite(Number(raw)) : raw);
        }
      } catch (error) {
        cache.set(key, error instanceof RangeError ? new Error('#LIMIT!') : error);
      } finally {
        visiting.delete(key);
      }
    }
    const value = cache.get(key);
    if (value instanceof Error) throw value;
    return value;
  }
  for (const [key, raw] of Object.entries(cells)) {
    if (!valid(key)) continue;
    try {
      display[key] = raw.startsWith('=') ? String(Number(read(key).toPrecision(15))) : raw.replace(/^'/, '');
    } catch (error) {
      display[key] = error.message;
    }
  }
  return display;
}

export function parseTable(text, separator = ',') {
  if (text.length > MAX_FILE) fail();
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', quoted = false, closed = false;
  function finishField() {
    if (row.length >= COLS || field.length > MAX_TEXT) fail();
    row.push(field);
    field = '';
    closed = false;
  }
  function finishRow() {
    if (rows.length >= ROWS) fail();
    finishField();
    rows.push(row);
    row = [];
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === separator) finishField();
    else if (ch === '\r' || ch === '\n') {
      finishRow();
      if (ch === '\r' && text[i + 1] === '\n') i++;
    } else if (closed) fail();
    else if (ch === '"' && !field) quoted = true;
    else field += ch;
  }
  if (quoted) fail();
  if (row.length || field || closed || !rows.length) finishRow();
  return rows;
}

// Build a new snapshot so invalid or oversized pastes never partly overwrite a sheet.
export function insertTable(cells, rows, r = 0, c = 0, literal = false) {
  const next = { ...cells };
  if (r + rows.length > ROWS || rows.some(row => c + row.length > COLS)) fail();
  rows.forEach((row, y) => row.forEach((text, x) => {
    const key = address(r + y, c + x);
    if (!text) delete next[key];
    else next[key] = literal && /^[=']/.test(text) ? "'" + text : text;
  }));
  return next;
}

export function exportCSV(cells) {
  const values = calculate(cells);
  let height = 1, width = 1;
  for (const key of Object.keys(values)) {
    height = Math.max(height, Number(key.slice(1)));
    width = Math.max(width, key.charCodeAt(0) - 64);
  }
  function quote(value) {
    const normalized = value.normalize('NFKC');
    if (/^[\s\p{Cc}\p{Cf}]*[=+@-]|^[ ]*[\t\r\n]/u.test(normalized) && !/^-\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value)) {
      value = "'" + value;
    }
    return '"' + value.replaceAll('"', '""') + '"';
  }
  return '\uFEFF' + Array.from({ length: height }, (_, r) =>
    Array.from({ length: width }, (_, c) => quote(values[address(r, c)] ?? '')).join(',')
  ).join('\r\n');
}

const styles = `
.sg-sheet{font:14px/1.5 system-ui,sans-serif;color:#18364a;background:white;border:1px solid #d5e2e8;border-radius:14px;overflow:hidden;min-width:0}
.sg-sheet .sg-tools,.sg-sheet .sg-bar{display:flex;align-items:center;gap:8px;padding:10px;flex-wrap:wrap}
.sg-sheet .sg-tools strong{margin-right:auto;font-size:16px}
.sg-sheet button{font:inherit;font-weight:600;padding:8px 12px;min-height:40px;border:0;border-radius:9px;cursor:pointer;background:#e3f3ee;color:#095846}
.sg-sheet button:last-of-type{background:#086852;color:white}
.sg-sheet .sg-bar{background:#eff6f8;border-block:1px solid #d5e2e8}
.sg-sheet .sg-bar b{min-width:42px;text-align:center;color:#086852}
.sg-sheet textarea{display:block;box-sizing:border-box;margin:0;width:100%;min-width:0;height:40px;min-height:0;padding:9px;background:white;color:#18364a;font:14px/21px system-ui,sans-serif;font-variant-numeric:tabular-nums;border:none;border-radius:0;resize:none;overflow:hidden;white-space:pre}
.sg-sheet .sg-bar textarea{flex:1;overflow:auto;border-radius:6px}
.sg-sheet :focus-visible,.sg-sheet textarea:focus{outline:2px solid #08775f;outline-offset:-2px}
.sg-sheet .sg-scroll{overflow:auto;max-height:min(55vh,490px);scroll-padding:38px 0 0 46px}
.sg-sheet table{border-spacing:0;border-collapse:separate;width:max-content;margin:0;table-layout:fixed}
.sg-sheet td,.sg-sheet th{padding:0;border:0;border-right:1px solid #dae5ea;border-bottom:1px solid #dae5ea}
.sg-sheet td{width:126px;min-width:126px}
.sg-sheet th{position:sticky;left:0;z-index:1;background:#f3f7fa;color:#405c70;min-width:44px;height:34px;text-align:center;font-size:13px}
.sg-sheet thead th{top:0;left:auto;z-index:2}
.sg-sheet thead th:first-child{left:0;z-index:3}
.sg-sheet textarea[aria-current]{background:#e2f7ef}
.sg-sheet textarea[aria-invalid=true]{color:#ad2929}
.sg-sheet p{padding:10px 14px;margin:0;color:#445e71;font-size:13px;overflow-wrap:anywhere}
.sg-sheet output{display:block;color:#086852;font-weight:600;max-height:3em;overflow:auto}
@media(max-width:650px){.sg-sheet textarea{font-size:16px;height:44px}.sg-sheet .sg-tools strong{width:100%}}
`;

export function sampleRows(t) {
  return [
    [t('Item', '项目'), t('Amount', '金额')],
    [t('Textbooks', '教材'), '45'],
    [t('Lunch', '午餐'), '12.5'],
    [t('Transit', '交通'), '8'],
    [t('Total', '合计'), '=SUM(B2:B4)'],
  ];
}

export function mountGrid(root, api) {
  const t = api.t ?? ((en, zh) => api.en ? en : zh);
  const title = t('Spreadsheet', '电子表格');
  const saved = api.load();
  let cells = {};
  // A first visit starts with sample rows so a first export is not an empty file.
  if (!saved) cells = Object.fromEntries(sampleRows(t).flatMap((row, r) =>
    row.map((value, c) => [address(r, c), value])));
  for (const [key, value] of Object.entries(saved?.cells ?? {})) {
    if (valid(key) && typeof value === 'string' && value && value.length <= MAX_TEXT + 1) cells[key] = value;
  }
  const sheet = document.createElement('section');
  sheet.className = 'sg-sheet';
  sheet.lang = api.language ?? (api.en ? 'en' : 'zh-CN');
  const columns = Array.from({ length: COLS }, (_, i) => letter(i));
  // Only fixed labels and generated addresses enter the markup.
  sheet.innerHTML = `<style>${styles}</style>
    <div class="sg-tools"><strong>${title}</strong>
      <input type="file" hidden accept=".csv,text/csv">
      <button type="button">${t('Import CSV', '导入 CSV')}</button>
      <button type="button">${t('Export CSV', '导出 CSV')}</button>
      <button type="button">${t('Export XLSX', '导出 XLSX')}</button>
    </div>
    <div class="sg-bar"><b>A1</b><i aria-hidden="true">ƒx</i>
      <textarea rows="1" spellcheck="false" maxlength="${MAX_TEXT}" placeholder="=SUM(A1:A5)"></textarea>
    </div>
    <div class="sg-scroll"><table aria-label="${title}">
      <thead><tr><th></th>${columns.map(col => `<th scope="col">${col}</th>`).join('')}</tr></thead>
      <tbody>${Array.from({ length: ROWS }, (_, r) =>
        `<tr><th scope="row">${r + 1}</th>${columns.map(col =>
          `<td><textarea rows="1" spellcheck="false" maxlength="${MAX_TEXT}" tabindex="-1" aria-label="${col}${r + 1}"></textarea></td>`
        ).join('')}</tr>`
      ).join('')}</tbody>
    </table></div>
    <p><output></output>${t('Paste tab-separated cells. Enter moves down. Use', '可粘贴制表符分隔的数据。按回车键下移。示例')}
    =A1*2 · =SUM(A1:A5) · =AVERAGE(B1:B5)</p>`;
  const bar = sheet.querySelector('.sg-bar textarea');
  const label = sheet.querySelector('b');
  const result = sheet.querySelector('output');
  const table = sheet.querySelector('table');
  const file = sheet.querySelector('input');
  const [open, download, downloadXlsx] = sheet.querySelectorAll('button');
  const editors = new Map(Array.from(table.querySelectorAll('textarea'), el => [el.getAttribute('aria-label'), el]));
  let active = 'A1', values = {};

  function select(key) {
    const last = editors.get(active);
    last.tabIndex = -1;
    last.removeAttribute('aria-current');
    active = key;
    const el = editors.get(key);
    el.tabIndex = 0;
    el.setAttribute('aria-current', 'true');
    label.textContent = key;
    bar.setAttribute('aria-label', t('Formula or value for ', '公式或数值 ') + key);
    bar.value = cells[key] ?? '';
    result.textContent = cells[key]?.startsWith('=') ? key + ' = ' + values[key] : '';
  }

  function refresh() {
    const previous = values;
    values = calculate(cells);
    for (const key of new Set([...Object.keys(previous), ...Object.keys(values)])) {
      const el = editors.get(key);
      const value = values[key] ?? '';
      if (!el.matches(':focus') && el.value !== value) el.value = value;
      el.setAttribute('aria-invalid', String(Boolean(cells[key]?.startsWith('=') && value.startsWith('#'))));
    }
    result.textContent = cells[active]?.startsWith('=') ? active + ' = ' + values[active] : '';
  }

  function commit(next) {
    cells = next;
    refresh();
    try {
      api.save({ cells: { ...cells } });
      return true;
    } catch {
      api.notify(t('Save failed. Export a copy.', '保存失败，请导出备份。'));
      return false;
    }
  }

  table.addEventListener('focusin', ({ target }) => {
    if (target.tagName !== 'TEXTAREA') return;
    select(target.getAttribute('aria-label'));
    target.value = bar.value;
    target.select();
  });
  table.addEventListener('focusout', ({ target }) => {
    if (target.tagName === 'TEXTAREA') target.value = values[target.getAttribute('aria-label')] ?? '';
  });
  sheet.addEventListener('input', ({ target }) => {
    if (target.tagName !== 'TEXTAREA') return;
    if (target !== bar) bar.value = target.value;
    commit(insertTable(cells, [[target.value]], Number(active.slice(1)) - 1, active.charCodeAt(0) - 65));
  });
  sheet.addEventListener('keydown', event => {
    const { target, key, shiftKey } = event;
    if (target.tagName !== 'TEXTAREA' || event.isComposing) return;
    if (key === 'Escape') { target.blur(); return; }
    let r = Number(active.slice(1)) - 1, c = active.charCodeAt(0) - 65;
    if (key === 'Enter') r += shiftKey ? -1 : 1;
    else if (target !== bar && key === 'ArrowUp') r--;
    else if (target !== bar && key === 'ArrowDown') r++;
    else if (target !== bar && key === 'ArrowLeft' && !target.selectionStart && !shiftKey) c--;
    else if (target !== bar && key === 'ArrowRight' && target.selectionEnd === target.value.length && !shiftKey) c++;
    else return;
    event.preventDefault();
    const next = editors.get(address(r, c));
    if (next) next.focus();
    else target.blur();
  });
  table.addEventListener('paste', event => {
    const text = event.clipboardData?.getData('text/plain');
    if (!text || (!/[\t\r\n]/.test(text) && text.length <= MAX_TEXT)) return;
    event.preventDefault();
    try {
      const rows = parseTable(text, '\t');
      commit(insertTable(cells, rows, Number(active.slice(1)) - 1, active.charCodeAt(0) - 65));
      bar.value = cells[active] ?? '';
      editors.get(active).value = bar.value;
    } catch {
      api.notify(t('Check the pasted data and available space (A1–Z100).', '请检查粘贴内容与剩余空间（A1–Z100）。'));
    }
  });
  open.onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files[0];
    file.value = '';
    if (!selected) return;
    let next;
    try {
      if (selected.size > MAX_FILE) fail();
      next = insertTable({}, parseTable(await selected.text()), 0, 0, true);
    } catch {
      api.notify(t('Check CSV format and size (1 MB, 100 rows, 26 columns).', '请检查 CSV 格式与大小（1 MB，100 行，26 列）。'));
      return;
    }
    if (!root.contains(sheet)) return;
    if (Object.keys(cells).length && !window.confirm(t('Replace this sheet with CSV data?', '用 CSV 数据替换当前表格？'))) return;
    const ok = commit(next);
    select('A1');
    sheet.querySelector('.sg-scroll').scrollTo(0, 0);
    if (ok) api.notify(t('CSV imported.', '已导入 CSV。'));
  };
  download.onclick = () => api.download('campus-grid.csv', exportCSV(cells), 'text/csv;charset=utf-8');
  downloadXlsx.onclick = () => api.download('campus-grid.xlsx', xlsx(cells, values),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  refresh();
  select('A1');
  root.replaceChildren(sheet);
}
