import test from 'node:test';
import assert from 'node:assert/strict';
import { canvasDimensions, computeLayout, outputDimensions, panAfterDrag, ZOOM_MAX } from './layout.js';
import { FORMATS, findFormat, outputFileName } from './formats.js';

const DCI_4K_WIDTH = 4096;
const UHD_WIDTH = 3840;
const SOURCE_3_2 = { width: 3000, height: 2000 };
const SOURCE_16_9 = { width: 1600, height: 900 };

test('lists the professional cinema ratios, sorted from narrow to wide', () => {
  const ids = FORMATS.map(f => f.id);
  assert.deepEqual(ids, ['1.33', '1.37', '1.43', '1.66', '1.75', '1.78', '1.85', '1.90', '2.00', '2.20', '2.35', '2.39', '2.40', '2.55', '2.76']);
  assert.deepEqual([...FORMATS].sort((a, b) => a.ratio - b.ratio), FORMATS);
});

test('finds a format by its id and returns undefined for unknown ids', () => {
  assert.equal(findFormat('2.39').ratio, 2.39);
  assert.equal(findFormat('9.99'), undefined);
});

test('the canvas is always 16:9 and its height follows from the width', () => {
  assert.deepEqual(canvasDimensions(DCI_4K_WIDTH), { width: 4096, height: 2304 });
  assert.deepEqual(canvasDimensions(UHD_WIDTH), { width: 3840, height: 2160 });
  assert.deepEqual(canvasDimensions(1920), { width: 1920, height: 1080 });
});

test('bars mode output is the 16:9 canvas for every format', () => {
  for (const format of FORMATS) {
    const layout = computeLayout({ mode: 'bars', ratio: format.ratio, width: UHD_WIDTH, source: SOURCE_3_2 });
    assert.equal(layout.width, 3840, format.id);
    assert.equal(layout.height, 2160, format.id);
  }
});

test('crop mode keeps the requested width and derives the height from the ratio', () => {
  const layout = computeLayout({ mode: 'crop', ratio: 2.39, width: DCI_4K_WIDTH, source: SOURCE_3_2 });
  assert.equal(layout.width, 4096);
  assert.equal(layout.height, 1714);
});

test('output dimensions depend on the mode, not on any source image', () => {
  const crop = outputDimensions({ mode: 'crop', ratio: 2.39, width: DCI_4K_WIDTH });
  const bars = outputDimensions({ mode: 'bars', ratio: 2.39, width: DCI_4K_WIDTH });
  assert.deepEqual(crop, { width: 4096, height: 1714 });
  assert.deepEqual(bars, { width: 4096, height: 2304 });
});

test('crop mode frame fills the whole output with no bars', () => {
  const layout = computeLayout({ mode: 'crop', ratio: 2.39, width: DCI_4K_WIDTH, source: SOURCE_3_2 });
  assert.deepEqual(layout.frame, { x: 0, y: 0, width: 4096, height: 1714 });
});

test('a wide format in bars mode puts the bars above and below, never at the sides', () => {
  const layout = computeLayout({ mode: 'bars', ratio: 2.39, width: UHD_WIDTH, source: SOURCE_3_2 });
  assert.equal(layout.frame.x, 0);
  assert.equal(layout.frame.width, 3840);
  assert.equal(layout.frame.height, 1607);
  assert.equal(layout.frame.y, Math.round((2160 - 1607) / 2));
});

test('a format narrower than 16:9 in bars mode puts the bars at the sides', () => {
  const layout = computeLayout({ mode: 'bars', ratio: 4 / 3, width: UHD_WIDTH, source: SOURCE_3_2 });
  assert.equal(layout.frame.y, 0);
  assert.equal(layout.frame.height, 2160);
  assert.equal(layout.frame.width, 2880);
  assert.equal(layout.frame.x, Math.round((3840 - 2880) / 2));
});

test('bars mode image always covers the whole 16:9 canvas', () => {
  for (const ratio of [1.33, 2.39]) {
    const layout = computeLayout({ mode: 'bars', ratio, width: UHD_WIDTH, source: SOURCE_3_2 });
    assert.ok(layout.image.x <= 0, `left edge, ${ratio}`);
    assert.ok(layout.image.y <= 0, `top edge, ${ratio}`);
    assert.ok(layout.image.x + layout.image.width >= layout.width, `right edge, ${ratio}`);
    assert.ok(layout.image.y + layout.image.height >= layout.height, `bottom edge, ${ratio}`);
  }
});

test('crop mode covers the frame with the source and cuts its overflow', () => {
  const layout = computeLayout({ mode: 'crop', ratio: 2.39, width: DCI_4K_WIDTH, source: SOURCE_3_2 });
  assert.ok(layout.image.x <= 0);
  assert.ok(layout.image.y <= 0);
  assert.ok(layout.image.x + layout.image.width >= layout.frame.width);
  assert.ok(layout.image.y + layout.image.height >= layout.frame.height);
});

test('zoom scales the image from its base placement', () => {
  const base = computeLayout({ mode: 'bars', ratio: 2.39, width: UHD_WIDTH, source: SOURCE_3_2 });
  const zoomed = computeLayout({ mode: 'bars', ratio: 2.39, width: UHD_WIDTH, source: SOURCE_3_2, zoom: 2 });
  assert.ok(Math.abs(zoomed.image.width - base.image.width * 2) < 1e-9);
});

test('zoom is clamped to the supported range', () => {
  const tooMuch = computeLayout({ mode: 'bars', ratio: 2.39, width: UHD_WIDTH, source: SOURCE_3_2, zoom: 50 });
  const capped = computeLayout({ mode: 'bars', ratio: 2.39, width: UHD_WIDTH, source: SOURCE_3_2, zoom: ZOOM_MAX });
  assert.deepEqual(tooMuch.image, capped.image);
});

test('a pan of -1 and +1 aligns the zoomed image with the left and right edges', () => {
  const left = computeLayout({ mode: 'bars', ratio: 2.39, width: UHD_WIDTH, source: SOURCE_3_2, zoom: 2, panX: -1 });
  const right = computeLayout({ mode: 'bars', ratio: 2.39, width: UHD_WIDTH, source: SOURCE_3_2, zoom: 2, panX: 1 });
  assert.equal(left.image.x, 0);
  assert.equal(right.image.x + right.image.width, 3840);
});

test('pan values beyond the range are clamped to the edges', () => {
  const far = computeLayout({ mode: 'crop', ratio: 2.39, width: DCI_4K_WIDTH, source: SOURCE_3_2, zoom: 2, panX: 9 });
  const edge = computeLayout({ mode: 'crop', ratio: 2.39, width: DCI_4K_WIDTH, source: SOURCE_3_2, zoom: 2, panX: 1 });
  assert.deepEqual(far.image, edge.image);
});

test('pan does nothing when the image has no overflow to move into', () => {
  const panned = computeLayout({ mode: 'bars', ratio: 2.39, width: UHD_WIDTH, source: SOURCE_16_9, panX: 1, panY: -1 });
  const centered = computeLayout({ mode: 'bars', ratio: 2.39, width: UHD_WIDTH, source: SOURCE_16_9 });
  assert.deepEqual(panned.image, centered.image);
});

test('dragging the image to the right moves the pan toward its left edge', () => {
  const pan = panAfterDrag({ startPan: 0, deltaPx: 50, slackPx: 100 });
  assert.equal(pan, -1);
});

test('a drag pans in proportion to the overflow it can move through', () => {
  const pan = panAfterDrag({ startPan: 0, deltaPx: 25, slackPx: 100 });
  assert.equal(pan, -0.5);
});

test('a drag on an image without overflow keeps the pan where it was', () => {
  const pan = panAfterDrag({ startPan: 0.3, deltaPx: 80, slackPx: 0 });
  assert.equal(pan, 0.3);
});

test('rejects a ratio, width or source size that cannot be laid out', () => {
  assert.throws(() => computeLayout({ mode: 'crop', ratio: 0, width: DCI_4K_WIDTH, source: SOURCE_3_2 }), RangeError);
  assert.throws(() => computeLayout({ mode: 'bars', ratio: 2.39, width: 0, source: SOURCE_3_2 }), RangeError);
  assert.throws(() => computeLayout({ mode: 'bars', ratio: 2.39, width: UHD_WIDTH, source: { width: 0, height: 10 } }), RangeError);
});

test('output file name carries the source name, ratio and size', () => {
  const name = outputFileName({ name: 'A001_C003.dpx', formatId: '2.39', width: 4096, height: 1714, extension: 'jpg' });
  assert.equal(name, 'A001_C003_2.39_4096x1714.jpg');
});

test('output file name keeps names without an extension', () => {
  const name = outputFileName({ name: 'still', formatId: '1.78', width: 3840, height: 2160, extension: 'png' });
  assert.equal(name, 'still_1.78_3840x2160.png');
});
