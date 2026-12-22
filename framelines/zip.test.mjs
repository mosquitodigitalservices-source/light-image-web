import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32, makeZip } from './zip.js';

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_CENTRAL = 0x06054b50;

test('computes the standard CRC-32 check value', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc32(bytes), 0xcbf43926);
});

test('writes one local header and one central entry per file, then the end record', async () => {
  const entries = [
    { name: 'a.jpg', data: new Uint8Array([1, 2, 3]) },
    { name: 'b.png', data: new Uint8Array([4, 5]) }
  ];
  const zip = new DataView(await makeZip(entries).arrayBuffer());
  const endAt = zip.byteLength - 22;

  assert.equal(zip.getUint32(0, true), LOCAL_HEADER);
  assert.equal(zip.getUint32(endAt, true), END_OF_CENTRAL);
  assert.equal(zip.getUint16(endAt + 10, true), 2);
  const centralAt = zip.getUint32(endAt + 16, true);
  assert.equal(zip.getUint32(centralAt, true), CENTRAL_HEADER);
});

test('stores each file uncompressed with its own size and CRC', async () => {
  const data = new Uint8Array([9, 8, 7, 6]);
  const zip = new DataView(await makeZip([{ name: 'x.jpg', data }]).arrayBuffer());

  assert.equal(zip.getUint16(8, true), 0);
  assert.equal(zip.getUint32(14, true), crc32(data));
  assert.equal(zip.getUint32(18, true), data.length);
  assert.equal(zip.getUint32(22, true), data.length);
});
