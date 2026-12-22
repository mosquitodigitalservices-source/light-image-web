// Minimal ZIP writer with no compression: JPEG and PNG are already compressed.
const encoder = new TextEncoder();
const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_CENTRAL = 0x06054b50;
const VERSION = 20;
const UTF8_FLAG = 0x0800;
const LOCAL_HEADER_SIZE = 30;
const CENTRAL_HEADER_SIZE = 46;
const END_RECORD_SIZE = 22;
const CRC_POLYNOMIAL = 0xedb88320;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? CRC_POLYNOMIAL ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// DOS date/time fields, so the files show the moment they were exported.
function dosDateTime(date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}

function localHeader({ nameBytes, crc, size, time, day }) {
  const view = new DataView(new ArrayBuffer(LOCAL_HEADER_SIZE));
  view.setUint32(0, LOCAL_HEADER, true);
  view.setUint16(4, VERSION, true);
  view.setUint16(6, UTF8_FLAG, true);
  view.setUint16(10, time, true);
  view.setUint16(12, day, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, size, true);
  view.setUint32(22, size, true);
  view.setUint16(26, nameBytes.length, true);
  return view;
}

function centralHeader({ nameBytes, crc, size, time, day, offset }) {
  const view = new DataView(new ArrayBuffer(CENTRAL_HEADER_SIZE));
  view.setUint32(0, CENTRAL_HEADER, true);
  view.setUint16(4, VERSION, true);
  view.setUint16(6, VERSION, true);
  view.setUint16(8, UTF8_FLAG, true);
  view.setUint16(12, time, true);
  view.setUint16(14, day, true);
  view.setUint32(16, crc, true);
  view.setUint32(20, size, true);
  view.setUint32(24, size, true);
  view.setUint16(28, nameBytes.length, true);
  view.setUint32(42, offset, true);
  return view;
}

function endRecord({ count, size, offset }) {
  const view = new DataView(new ArrayBuffer(END_RECORD_SIZE));
  view.setUint32(0, END_OF_CENTRAL, true);
  view.setUint16(8, count, true);
  view.setUint16(10, count, true);
  view.setUint32(12, size, true);
  view.setUint32(16, offset, true);
  return view;
}

// entries: [{ name, data: Uint8Array }] -> Blob of a .zip file.
export function makeZip(entries, now = new Date()) {
  const { time, day } = dosDateTime(now);
  const parts = [];
  const central = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBytes = encoder.encode(name);
    const meta = { nameBytes, crc: crc32(data), size: data.length, time, day };
    const local = localHeader(meta);
    parts.push(local, nameBytes, data);
    central.push(centralHeader({ ...meta, offset }), nameBytes);
    offset += LOCAL_HEADER_SIZE + nameBytes.length + data.length;
  }

  const centralSize = central.reduce((sum, part) => sum + part.byteLength, 0);
  parts.push(...central, endRecord({ count: entries.length, size: centralSize, offset }));
  return new Blob(parts, { type: 'application/zip' });
}
