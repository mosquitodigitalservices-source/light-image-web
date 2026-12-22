// State of one image in Deliver. Each function returns a new item; nothing is edited in place.
// An image can be framed (framed), compressed (compressed), or both. After framing, `pending`
// asks the user whether to compress it. Changing the framing or compression clears the results.

const COMPRESSIBLE = new Set(['jpeg', 'png', 'webp', 'heic']);

export const stemOf = name => (name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name);

export function createItem({ id, file, name, format, canFrame }) {
  return { id, file, name, format, canFrame, framed: null, compressed: null, pending: false };
}

export const canCompress = item => COMPRESSIBLE.has(item.format);

export const markFramed = (item, size) => ({ ...item, framed: { width: size.width, height: size.height }, compressed: null, pending: true });

export const decline = item => ({ ...item, pending: false });

export const markCompressed = (item, compressed) => ({ ...item, compressed, pending: false });

export const invalidate = item => ({ ...item, framed: null, compressed: null, pending: false });

// Which result an export button saves: the compressed file when there is one, else the framed image.
export function exportTarget(item) {
  if (item.compressed) return 'compressed';
  if (item.framed) return 'framed';
  return null;
}
