// Small ZIP32 writer for locally generated Open XML parts. Store without compression.
const encoder = new TextEncoder();
const escapes = { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' };
export function xml(text) {
  return String(text).replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,'')
    .replace(/[&<>"']/g, c => escapes[c]);
}
const crcTable = Uint32Array.from({length:256}, (_, i) => {
  for (let n = 0; n < 8; n++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i;
});
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}
export function zip(files) {
  const records = [], directory = [];
  let offset = 0, size = 0;
  for (const [path, content] of Object.entries(files)) {
    const name = encoder.encode(path), data = encoder.encode(content);
    const crc = crc32(data);
    function header(central) {
      const bytes = new Uint8Array((central ? 46 : 30) + name.length);
      const view = new DataView(bytes.buffer);
      let at = 0;
      function word(value) { view.setUint16(at,value,true); at += 2; }
      function dword(value) { view.setUint32(at,value,true); at += 4; }
      dword(central ? 0x02014b50 : 0x04034b50);
      if (central) word(20);
      word(20); word(0x800); word(0); word(0); word(33);
      dword(crc); dword(data.length); dword(data.length);
      word(name.length); word(0);
      if (central) { word(0); word(0); word(0); dword(0); dword(offset); }
      bytes.set(name,at);
      return bytes;
    }
    const local = header(false), index = header(true);
    records.push(local, data);
    directory.push(index);
    offset += local.length + data.length;
    size += index.length;
  }
  if (directory.length >= 65535 || offset + size >= 0xffffffff) throw new RangeError('ZIP32 size exceeded');
  const out = new Uint8Array(offset + size + 22);
  let cursor = 0;
  for (const part of records.concat(directory)) { out.set(part,cursor); cursor += part.length; }
  const end = new DataView(out.buffer,cursor);
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,directory.length,true);
  end.setUint16(10,directory.length,true);
  end.setUint32(12,size,true);
  end.setUint32(16,offset,true);
  return out;
}
