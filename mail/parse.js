// Pure helpers that turn the text of a shooting order ("orden de rodaje")
// into mail fields. No DOM and no network, so they can be tested in Node.

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MONTH_RE = MONTHS.join('|') + '|setiembre';
const LONG_DATE = new RegExp(`\\b(\\d{1,2})\\s*(?:de\\s+)?(${MONTH_RE})\\s*(?:de\\s+|del\\s+)?(\\d{4})\\b`, 'i');
const SHORT_DATE = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/;
const COMPANY = /([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ&.' -]{1,40}?)\s*,?\s+(S\.?\s?L\.?U?|S\.?\s?A\.?|A\.?I\.?E\.?)(?=[\s,.]|$)/;
const PRODUCER_LABEL = /\bPRODUCTORA\b(?!\s+EJECUTIVA)\s*:?\s+([A-ZÁÉÍÓÚÑ0-9&][A-ZÁÉÍÓÚÑ0-9&.' -]*?)(?=\s{2,}|\s+\d|\s*$)/;
const FILENAME_NOISE = /^(orden|ordenes|órdenes|rodaje|unidad|ud|dia|día|day|jornada|lunes|martes|miercoles|miércoles|jueves|viernes|sabado|sábado|domingo|de|del|la|el|pdf)$/i;

export const pad2 = n => String(n).padStart(2, '0');

/** Text lines (top to bottom) built from pdf.js text items of one page. */
export function itemsToLines(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const x = it.transform[4];
    const y = it.transform[5];
    const h = Math.abs(it.transform[3]) || it.height || 10;
    let row = rows.find(r => Math.abs(r.y - y) <= h * 0.4);
    if (!row) { row = { y, parts: [] }; rows.push(row); }
    row.parts.push({ x, w: it.width || 0, h, str: it.str });
  }
  return rows
    .sort((a, b) => b.y - a.y)
    .map(r => joinParts([...r.parts].sort((a, b) => a.x - b.x)))
    .map(s => s.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);
}

// Glue letter-spaced glyphs ("O R D E N") back into words using the real gaps.
function joinParts(parts) {
  return parts.reduce((acc, p, i) => {
    if (i === 0) return p.str;
    const prev = parts[i - 1];
    const gap = p.x - (prev.x + prev.w);
    return acc + (gap > p.h * 0.25 ? ' ' : '') + p.str;
  }, '');
}

/** First date found, as {d, m, y} with a 4-digit year, or null. */
export function findDate(text) {
  const long = text.match(LONG_DATE);
  if (long) {
    const name = long[2].toLowerCase();
    const m = name === 'setiembre' ? 9 : MONTHS.indexOf(name) + 1;
    return { d: +long[1], m, y: +long[3] };
  }
  const short = text.match(SHORT_DATE);
  if (short && +short[2] >= 1 && +short[2] <= 12 && +short[1] >= 1 && +short[1] <= 31) {
    const y = short[3].length === 2 ? 2000 + +short[3] : +short[3];
    return { d: +short[1], m: +short[2], y };
  }
  return null;
}

/** "12/10/26" style date for the subject. */
export const formatDate = date => date ? `${pad2(date.d)}/${pad2(date.m)}/${String(date.y).slice(-2)}` : '';

const titleCase = s => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
const tidy = s => titleCase(s.replace(/\s+/g, ' ').replace(/[\s,.:-]+$/, '').trim());

/** Production company: a "PRODUCTORA X" label first, then a company name (S.L., AIE…). */
export function findProducer(lines) {
  for (const line of lines) {
    const m = line.match(PRODUCER_LABEL);
    if (m && m[1].trim().length > 1) return tidy(m[1]);
  }
  for (const line of lines) {
    const m = line.match(COMPANY);
    if (m) return tidy(m[1]);
  }
  return '';
}

/** Project guessed from the file name: first word that is not "orden", a number, a weekday… */
export function projectFromFilename(name) {
  const words = name
    .replace(/\.pdf$/i, '')
    .split(/[\s_\-–—·.,()#]+/)
    .filter(w => w && !FILENAME_NOISE.test(w) && !/^\d/.test(w));
  return words[0] ? words[0].toUpperCase() : '';
}

/** All fields the page can prefill from one PDF. */
export function parseOrder(lines, filename) {
  return {
    project: projectFromFilename(filename),
    producer: findProducer(lines),
    date: findDate(lines.join('\n')),
  };
}

export const buildSubject = ({ project, producer, dateText }) =>
  ['Stills', project, producer && `x ${producer}`, dateText].filter(Boolean).join(' ');

/** Gmail compose URL: it only opens a draft, nothing is sent until the user does it. */
export const gmailUrl = ({ subject, body }) =>
  `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
