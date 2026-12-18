import { xml, zip } from './studio-zip.js';

const schemas = 'http://schemas.openxmlformats.org';
const rel = `${schemas}/officeDocument/2006/relationships`;
const ns = `xmlns:p="${schemas}/presentationml/2006/main" xmlns:a="${schemas}/drawingml/2006/main" xmlns:r="${rel}"`;
const mime = 'application/vnd.openxmlformats-officedocument.';
const palettes = {
  night: { ink: 'F4FBFF', paper: '102645', accent: '68E2CE' },
  paper: { ink: '412538', paper: 'FFF2DF', accent: 'B63D27' },
  mint: { ink: '133E3B', paper: 'DCF6EB', accent: '087161' },
};

function relationships(entries) {
  return `<Relationships xmlns="${schemas}/package/2006/relationships">${entries.map(([type, target], i) =>
    `<Relationship Id="rId${i + 1}" Type="${rel}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
}

function themePart({ ink, paper, accent }) {
  const colors = {
    dk1: '000000', lt1: 'FFFFFF', dk2: ink, lt2: paper, accent1: accent,
    accent2: '2464DA', accent3: 'F39E45', accent4: '9481DB', accent5: 'ED7583',
    accent6: '489EB9', hlink: '2464DA', folHlink: '834DB0',
  };
  const fonts = '<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface="Arial"/>';
  // DrawingML requires three entries per style list.
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  return `<a:theme ${ns} name="Campus"><a:themeElements>
    <a:clrScheme name="Campus">${Object.entries(colors).map(([key, value]) =>
      `<a:${key}><a:srgbClr val="${value}"/></a:${key}>`).join('')}</a:clrScheme>
    <a:fontScheme name="Campus"><a:majorFont>${fonts}</a:majorFont><a:minorFont>${fonts}</a:minorFont></a:fontScheme>
    <a:fmtScheme name="Campus">
      <a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst>
      <a:lnStyleLst>${[1, 2, 3].map(w => `<a:ln w="${w * 12700}">${fill}</a:ln>`).join('')}</a:lnStyleLst>
      <a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst>
      <a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst>
    </a:fmtScheme></a:themeElements></a:theme>`;
}

function canvas(shapes = '', paper) {
  const background = paper ? `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${paper}"/></a:solidFill></p:bgPr></p:bg>` : '';
  return `<p:cSld>${background}<p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
    <p:grpSpPr/>${shapes}</p:spTree></p:cSld>`;
}

// Coordinates are points on a 960 × 540 slide. DrawingML uses 12,700 EMUs per point.
function textBox(id, name, lines, y, height, size, color, align, anchor, bulletColor) {
  const title = name === 'Title';
  const bullet = bulletColor
    ? `<a:buClr><a:srgbClr val="${bulletColor}"/></a:buClr><a:buChar char="•"/>` : '<a:buNone/>';
  const indent = bulletColor ? 'marL="457200" indent="-457200"' : '';
  const paragraphs = lines.map(line => `<a:p>
    <a:pPr algn="${align}" ${indent}>${bullet}</a:pPr>
    <a:r><a:rPr sz="${size * 100}" b="${name === 'Body' ? 0 : 1}">
      <a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Arial"/>
    </a:rPr><a:t>${xml(line)}</a:t></a:r></a:p>`).join('');
  return `<p:sp>
    <p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr txBox="1"/>
      <p:nvPr>${title ? '<p:ph type="title"/>' : ''}</p:nvPr></p:nvSpPr>
    <p:spPr><a:xfrm><a:off x="${67 * 12700}" y="${y * 12700}"/>
      <a:ext cx="${826 * 12700}" cy="${height * 12700}"/></a:xfrm>
      <a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
    <p:txBody><a:bodyPr anchor="${anchor}" wrap="square" lIns="0" rIns="0" tIns="0" bIns="0">
      <a:normAutofit/></a:bodyPr><a:lstStyle/>${paragraphs || '<a:p/>'}</p:txBody></p:sp>`;
}

function slidePart({ title, body, layout }, number, { paper, ink, accent }) {
  const cover = layout === 'cover';
  const points = layout === 'points';
  const align = cover ? 'ctr' : 'l';
  const lines = body.split(/\r\n?|\n/);
  const split = cover ? 274 : 188;
  const shapes = [
    textBox(2, 'Title', title.split(/\r\n?|\n/), 78, split - 78, cover ? 68 : 46, ink, align, 'b'),
    textBox(3, 'Body', points ? lines.filter(line => line.trim()) : lines,
      split + 20, 480 - split, 28, ink, align, 't', points && accent),
    textBox(4, 'Slide number', [String(number).padStart(2, '0')], 36, 30, 18, accent, 'l', 'ctr'),
  ];
  return `<p:sld ${ns}>${canvas(shapes.join(''), paper)}</p:sld>`;
}

export function pptx({ slides, theme }) {
  const palette = Object.hasOwn(palettes, theme) ? palettes[theme] : palettes.night;
  const files = {};
  const overrides = [];
  function part(path, type, content) {
    files[path] = content;
    overrides.push(`<Override PartName="/${path}" ContentType="${mime}${type}+xml"/>`);
  }

  files['_rels/.rels'] = relationships([['officeDocument', 'ppt/presentation.xml']]);
  const links = [['slideMaster', 'slideMasters/slideMaster1.xml']];
  const ids = slides.map((slide, i) => {
    const path = `slide${i + 1}.xml`;
    part('ppt/slides/' + path, 'presentationml.slide', slidePart(slide, i + 1, palette));
    files[`ppt/slides/_rels/${path}.rels`] = relationships([['slideLayout', '../slideLayouts/slideLayout1.xml']]);
    links.push(['slide', 'slides/' + path]);
    return `<p:sldId id="${256 + i}" r:id="rId${links.length}"/>`;
  });

  files['ppt/_rels/presentation.xml.rels'] = relationships(links);
  part('ppt/presentation.xml', 'presentationml.presentation.main', `<p:presentation ${ns}>
    <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
    <p:sldIdLst>${ids.join('')}</p:sldIdLst>
    <p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/>
  </p:presentation>`);

  files['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = relationships([
    ['slideLayout', '../slideLayouts/slideLayout1.xml'], ['theme', '../theme/theme1.xml'],
  ]);
  part('ppt/slideMasters/slideMaster1.xml', 'presentationml.slideMaster', `<p:sldMaster ${ns}>
    ${canvas('', palette.paper)}
    <p:clrMap bg1="lt2" tx1="dk2" bg2="lt1" tx2="dk1" accent1="accent1" accent2="accent2"
      accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
    <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
  </p:sldMaster>`);
  files['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] = relationships([['slideMaster', '../slideMasters/slideMaster1.xml']]);
  part('ppt/slideLayouts/slideLayout1.xml', 'presentationml.slideLayout',
    `<p:sldLayout ${ns} type="blank" preserve="1">${canvas()}</p:sldLayout>`);
  part('ppt/theme/theme1.xml', 'theme', themePart(palette));
  files['[Content_Types].xml'] = `<Types xmlns="${schemas}/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>${overrides.join('')}</Types>`;
  return zip(files);
}
