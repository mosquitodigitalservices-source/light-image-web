// Run: node --test mail/parse.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { findDate, formatDate, findProducer, projectFromFilename, buildSubject, gmailUrl, itemsToLines } from './parse.js';

test('reads long Spanish dates with or without "de"', () => {
  assert.deepEqual(findDate('MIÉRCOLES, 26 de agosto de 2026'), { d: 26, m: 8, y: 2026 });
  assert.deepEqual(findDate('viernes, 17 julio 2026'), { d: 17, m: 7, y: 2026 });
});

test('reads numeric dates and formats them as dd/mm/yy', () => {
  assert.equal(formatDate(findDate('Fecha 12/10/2026')), '12/10/26');
  assert.equal(findDate('sin fecha'), null);
});

test('prefers the PRODUCTORA label over company names', () => {
  assert.equal(findProducer(['PRODUCTORA EJECUTIVA CELIA PRIETO', 'PRODUCTORA HARRY  2º AD(Pepe Nieto)']), 'Harry');
  assert.equal(findProducer(['ONZA ENTERTAINMENT S.L.']), 'Onza Entertainment');
  assert.equal(findProducer(['nada aquí']), '');
});

test('guesses the project from the file name', () => {
  assert.equal(projectFromFilename('SG2 - ORDEN UNIDAD 2 32 MIÉRCOLES 26 DE AGOSTO 2026.pdf'), 'SG2');
  assert.equal(projectFromFilename('AMA_ORDEN DÍA 16 170726.pdf'), 'AMA');
  assert.equal(projectFromFilename('ORDEN ONCE _ HARRY.pdf'), 'ONCE');
});

test('builds the subject and skips empty parts', () => {
  assert.equal(buildSubject({ project: 'SG2', producer: 'Onza', dateText: '26/08/26' }), 'Stills SG2 x Onza 26/08/26');
  assert.equal(buildSubject({ project: 'AMA', producer: '', dateText: '17/07/26' }), 'Stills AMA 17/07/26');
});

test('encodes subject and body in the Gmail URL', () => {
  const url = gmailUrl({ subject: 'Stills A & B', body: '¡Hola!\nAdiós' });
  assert.match(url, /^https:\/\/mail\.google\.com\/mail\/\?view=cm&fs=1&su=Stills%20A%20%26%20B&body=/);
  assert.ok(url.includes('%0A'));
});

test('joins letter-spaced glyphs into words', () => {
  const glyph = (str, x) => ({ str, width: 5, transform: [10, 0, 0, 10, x, 100] });
  const items = [glyph('O', 0), glyph('R', 5.5), glyph('D', 11), glyph('A', 30), glyph('Y', 35.5)];
  assert.deepEqual(itemsToLines(items), ['ORD AY']);
});
