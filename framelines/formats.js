// Professional cinema frame ratios (width / height) and common output sizes.
// Each id is the ratio as people name it on set, so it doubles as the label.
export const FORMATS = [
  { id: '1.33', ratio: 4 / 3, name: 'Full Aperture / 4:3' },
  { id: '1.37', ratio: 1.37, name: 'Academy' },
  { id: '1.43', ratio: 1.43, name: 'IMAX 70 mm (film)' },
  { id: '1.66', ratio: 5 / 3, name: 'European widescreen' },
  { id: '1.75', ratio: 1.75, name: 'Italian widescreen' },
  { id: '1.78', ratio: 16 / 9, name: 'HD / UHD 16:9' },
  { id: '1.85', ratio: 1.85, name: 'US widescreen (Flat)' },
  { id: '1.90', ratio: 1.9, name: 'IMAX Digital' },
  { id: '2.00', ratio: 2, name: 'Univisium' },
  { id: '2.20', ratio: 2.2, name: '70 mm' },
  { id: '2.35', ratio: 2.35, name: 'CinemaScope (anamorphic)' },
  { id: '2.39', ratio: 2.39, name: 'Scope (DCI)' },
  { id: '2.40', ratio: 2.4, name: 'Scope (Blu-ray / TV)' },
  { id: '2.55', ratio: 2.55, name: 'CinemaScope 2.55' },
  { id: '2.76', ratio: 2.76, name: 'Ultra Panavision 70' }
];

// Output widths. The height is always 16:9 of the width (see canvasDimensions in layout.js).
export const RESOLUTIONS = [
  { id: 'dci4k', name: 'DCI 4K', width: 4096 },
  { id: 'uhd', name: 'UHD 4K', width: 3840 },
  { id: 'dci2k', name: 'DCI 2K', width: 2048 },
  { id: 'hd', name: 'HD', width: 1920 }
];

export const findFormat = id => FORMATS.find(format => format.id === id);

// "A001_C003.dpx" + "2.39" + 4096x1714 + "jpg" -> "A001_C003_2.39_4096x1714.jpg"
export function outputFileName({ name, formatId, width, height, extension }) {
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  return `${base}_${formatId}_${width}x${height}.${extension}`;
}
