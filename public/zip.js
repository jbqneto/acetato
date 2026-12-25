// ZIP without compression, enough to deliver small text files. files: {path: text}.
const crc = (bytes) => { let c = -1; for (const b of bytes) { c ^= b; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
export function zip(files) {
  const enc = new TextEncoder(), local = [], central = [];
  let at = 0, listed = 0;
  const record = (fields) => { const v = new DataView(new ArrayBuffer(fields.reduce((n, [size]) => n + size, 0))); let o = 0; for (const [size, x] of fields) { size === 4 ? v.setUint32(o, x, true) : v.setUint16(o, x, true); o += size; } return new Uint8Array(v.buffer); };
  for (const [path, text] of Object.entries(files)) {
    const name = enc.encode(path), data = enc.encode(text);
    // version, UTF-8 names, stored, time, date (1980-01-01), checksum, sizes, name length, extra
    const common = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 33], [4, crc(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
    const head = record([[4, 0x04034b50], ...common]), entry = record([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]);
    local.push(head, name, data); central.push(entry, name);
    at += head.length + name.length + data.length; listed += entry.length + name.length;
  }
  const n = Object.keys(files).length;
  return new Blob([...local, ...central, record([[4, 0x06054b50], [2, 0], [2, 0], [2, n], [2, n], [4, listed], [4, at], [2, 0]])], { type: 'application/zip' });
}
