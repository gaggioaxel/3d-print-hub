// Minimal zip writer: files stored as they are (no compression), enough to hand several STLs over in one
// download. Pure function, no DOM: makeZip([{ name, data }]) -> Uint8Array (data: Uint8Array or ArrayBuffer).
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function makeZip(files, date = new Date()) {
  const enc = new TextEncoder();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const dosDate = ((Math.max(date.getFullYear(), 1980) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const entries = files.map(({ name, data }) => {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    return { name: enc.encode(name), bytes, crc: crc32(bytes) };
  });
  const localSize = entries.reduce((s, e) => s + 30 + e.name.length + e.bytes.length, 0);
  const centralSize = entries.reduce((s, e) => s + 46 + e.name.length, 0);
  const out = new Uint8Array(localSize + centralSize + 22);
  const dv = new DataView(out.buffer);
  let o = 0;
  const header = (sig, e, central, offset) => {
    dv.setUint32(o, sig, true); o += 4;
    if (central) { dv.setUint16(o, 20, true); o += 2; } // version made by
    dv.setUint16(o, 20, true); // version needed
    dv.setUint16(o + 2, 0x0800, true); // UTF-8 names
    dv.setUint16(o + 4, 0, true); // stored
    dv.setUint16(o + 6, dosTime, true);
    dv.setUint16(o + 8, dosDate, true);
    dv.setUint32(o + 10, e.crc, true);
    dv.setUint32(o + 14, e.bytes.length, true);
    dv.setUint32(o + 18, e.bytes.length, true);
    dv.setUint16(o + 22, e.name.length, true);
    dv.setUint16(o + 24, 0, true); // extra
    o += 26;
    if (central) {
      dv.setUint16(o, 0, true); // comment
      dv.setUint16(o + 2, 0, true); // disk
      dv.setUint16(o + 4, 0, true); // internal attrs
      dv.setUint32(o + 6, 0, true); // external attrs
      dv.setUint32(o + 10, offset, true);
      o += 14;
    }
    out.set(e.name, o); o += e.name.length;
  };
  const offsets = [];
  for (const e of entries) {
    offsets.push(o);
    header(0x04034b50, e, false);
    out.set(e.bytes, o); o += e.bytes.length;
  }
  const cdStart = o;
  entries.forEach((e, i) => header(0x02014b50, e, true, offsets[i]));
  dv.setUint32(o, 0x06054b50, true);
  dv.setUint16(o + 4, 0, true);
  dv.setUint16(o + 6, 0, true);
  dv.setUint16(o + 8, entries.length, true);
  dv.setUint16(o + 10, entries.length, true);
  dv.setUint32(o + 12, o - cdStart, true);
  dv.setUint32(o + 16, cdStart, true);
  dv.setUint16(o + 20, 0, true);
  return out;
}
