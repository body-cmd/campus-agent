import { zip, xml } from './studio-zip.js';
import { numeric, valid, validatedFormula } from './studio-grid.js';

const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg = 'http://schemas.openxmlformats.org/package/2006';
const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

function relationship(kind, target) {
  return `<Relationships xmlns="${pkg}/relationships">
    <Relationship Id="rId1" Type="${rel}/${kind}" Target="${target}"/>
  </Relationships>`;
}

function cell(key, raw, values) {
  const value = values[key];
  const formula = validatedFormula(values, key, raw);
  if (formula && numeric.test(value) && Number.isFinite(Number(value))) {
    return `<c r="${key}"><f>${xml(formula)}</f><v>${Number(value)}</v></c>`;
  }
  if (numeric.test(raw.trim()) && Number.isFinite(Number(raw))) {
    return `<c r="${key}"><v>${Number(raw)}</v></c>`;
  }
  // Literal imports, URLs and calculation errors are always inert inline strings.
  const text = xml(value).replaceAll('\r', '&#13;');
  return `<c r="${key}" t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
}

export function xlsx(cells, values) {
  const rows = [];
  for (const key of Object.keys(cells).filter(valid).sort()) {
    const row = Number(key.slice(1));
    (rows[row] ??= []).push(cell(key, cells[key], values));
  }
  const data = rows.map((cells, row) => `<row r="${row}">${cells.join('')}</row>`).join('');
  return zip({
    '[Content_Types].xml': `<Types xmlns="${pkg}/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/>
    </Types>`,
    '_rels/.rels': relationship('officeDocument', 'xl/workbook.xml'),
    'xl/workbook.xml': `<workbook xmlns="${main}" xmlns:r="${rel}">
      <sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>
    </workbook>`,
    'xl/_rels/workbook.xml.rels': relationship('worksheet', 'worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${main}"><sheetData>${data}</sheetData></worksheet>`,
  });
}
