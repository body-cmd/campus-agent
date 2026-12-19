import test from 'node:test';
import assert from 'node:assert/strict';
import { xlsx } from '../static/studio-grid-export.js';
import { calculate, exportCSV, insertTable, parseTable, mountGrid, sampleRows } from '../static/studio-grid.js';

test('entry point and recalculation across dependent cells', () => {
  assert.equal(typeof mountGrid, 'function');
  const cells = { C1: '= (b1 + .5) * -2 + 8/4', B1: '=a1+2*3', A1: '2' };
  assert.equal(calculate(cells).C1, '-15');
  cells.A1 = '3';
  assert.equal(calculate(cells).C1, '-17');
});

test('aggregates handle rectangles, blanks, zero, text and nested expressions', () => {
  const values = calculate({
    A1: '4', B1: '0', A2: '课程', B2: '=A1*2',
    C1: '=average(B3:A1)', C2: '=SUM(A1:B3, C1, -2, SUM(1,2))',
    C3: '=AVERAGE(A2,A3)', C4: '=A3+1',
  });
  assert.deepEqual([values.C1, values.C2, values.C3, values.C4], ['4', '17', '#DIV/0!', '1']);
});

test('cycles and errors propagate without breaking unrelated cells', () => {
  const cells = { A1: '=SUM(B1:B2)', B1: '=A1', C1: '=B1+1', D1: '=2/0',
    E1: '=Z101', F1: '=1e999', G1: 'abc', H1: '=G1+1', I1: '=1+2' };
  assert.deepEqual(Object.values(calculate(cells)), [
    '#CYCLE!', '#CYCLE!', '#CYCLE!', '#DIV/0!', '#REF!', '#NUM!', 'abc', '#VALUE!', '3',
  ]);
});

test('rejects executable expressions, partial matches and excessive complexity', () => {
  for (const source of ['globalThis.alert(1)', '1;2', '1 2', 'A1.constructor', 'SUM(1,)', '(1', '1+']) {
    assert.equal(calculate({ A1: '=' + source }).A1, '#ERROR!');
  }
  assert.equal(calculate({ A1: '=' + '-'.repeat(300) + '1' }).A1, '#LIMIT!');
});

test('tab paste is offset, clears empty fields and fails atomically on overflow', () => {
  const cells = { C2: 'old' };
  const rows = parseTable('5\t\r\n"中文\tα"\t=B2+1\r\n', '\t');
  assert.deepEqual(calculate(insertTable(cells, rows, 1, 1)), { B2: '5', B3: '中文\tα', C3: '6' });
  assert.throws(() => insertTable(cells, rows, 99, 25));
  assert.deepEqual(cells, { C2: 'old' });
});

test('CSV handles BOM, embedded lines, quotes, Unicode and sparse rows', () => {
  const cells = { A1: '你好, café', C1: 'a"b', B3: 'x\r\ny' };
  const csv = exportCSV(cells);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.deepEqual(insertTable({}, parseTable(csv), 0, 0, true), cells);
  for (const bad of ['"unclosed', '"a"x', ','.repeat(26), '\n'.repeat(101), 'a'.repeat(4097)]) {
    assert.throws(() => parseTable(bad));
  }
});

test('CSV imports remain literal and exports neutralize formula prefixes', () => {
  const inputs = ['=1+1', '+1', '-2+3', '@SUM(1)', ' \t=1', '＝1', '\rX', '\u200b@cmd'];
  const cells = insertTable({}, [inputs], 0, 0, true);
  assert.deepEqual(Object.values(calculate(cells)), inputs);
  assert.deepEqual(parseTable(exportCSV(cells))[0], inputs.map(s => "'" + s));
  assert.deepEqual(parseTable(exportCSV({ A1: '=1+1', B1: '-3.5', C1: "'=cmd" })), [['2', '-3.5', "'=cmd"]]);
});

// studio-zip stores UTF-8 entries without compression.
function unpack(bytes) {
  assert.ok(bytes instanceof Uint8Array);
  const buf = Buffer.from(bytes), parts = {};
  let i = 0;
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const endName = i + 30 + buf.readUInt16LE(i + 26);
    const start = endName + buf.readUInt16LE(i + 28);
    const end = start + buf.readUInt32LE(i + 18);
    parts[buf.toString('utf8', i + 30, endName)] = buf.toString('utf8', start, end);
    i = end;
  }
  assert.equal(buf.readUInt32LE(i), 0x02014b50);
  return parts;
}

test('XLSX links the workbook and sparse sheet with numeric formula caches', () => {
  const cells = { Z100: '= average(A2:A10, sum(A2,A10))', A10: '-1.5', B2: '=A2*2', A2: '3e0' };
  const parts = unpack(xlsx(cells, calculate(cells)));
  assert.match(parts['[Content_Types].xml'], /spreadsheetml\.sheet\.main\+xml/);
  assert.match(parts['_rels/.rels'], /Target="xl\/workbook.xml"/);
  assert.match(parts['xl/workbook.xml'], /r:id="rId1"/);
  assert.match(parts['xl/_rels/workbook.xml.rels'], /Target="worksheets\/sheet1.xml"/);
  const sheet = parts['xl/worksheets/sheet1.xml'];
  assert.match(sheet, /<row r="2"><c r="A2"><v>3<\/v><\/c><c r="B2"><f>A2\*2<\/f><v>6<\/v>/);
  assert.ok(sheet.includes('<c r="Z100"><f>AVERAGE(A2:A10,SUM(A2,A10))</f><v>1</v>'));
  assert.deepEqual([...sheet.matchAll(/<row r="(\d+)"/g)].map(m => m[1]), ['2', '10', '100']);
  assert.ok(unpack(xlsx({}, calculate({})))['xl/worksheets/sheet1.xml'].includes('<sheetData></sheetData>'));
});

test('XLSX keeps literals inert and refuses unsafe, stale and failed formulas', () => {
  const cells = { A1: '=HYPERLINK("https://example.org")', A2: "=cmd|' /C calc'!A0",
    B1: "'=SUM(A1:A2)", B2: 'https://example.org', C1: "'001", C2: ' <f>&中文\0 ',
    D1: '=D1', D2: '=1/0', E1: '=2+2', 'A1"><f>': 'bad' };
  const values = calculate(cells);
  cells.E1 = '=WEBSERVICE("https://example.org")';
  values.A1 = '7';
  const parts = unpack(xlsx(cells, values));
  assert.doesNotMatch(Object.values(parts).join(''), /<f>|<hyperlink|External|WEBSERVICE|cmd\||\0/);
  const sheet = parts['xl/worksheets/sheet1.xml'];
  for (const text of ['=SUM(A1:A2)', 'https://example.org', '001', ' &lt;f&gt;&amp;中文 ', '#CYCLE!', '#DIV/0!']) {
    assert.ok(sheet.includes('<t xml:space="preserve">' + text + '</t>'));
  }
});

test('first-visit sample rows give a non-empty export in both languages', () => {
  for (const t of [(en) => en, (en, zh) => zh]) {
    const rows = sampleRows(t);
    const cells = Object.fromEntries(rows.flatMap((row, r) => row.map((v, c) => [String.fromCharCode(65 + c) + (r + 1), v])));
    assert.equal(calculate(cells).B5, '65.5');
    assert.match(exportCSV(cells), /\n.*,"?65\.5"?/);
  }
});
