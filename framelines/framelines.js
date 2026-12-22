import { FORMATS, RESOLUTIONS, findFormat, outputFileName } from './formats.js';
import { MODE_BARS, MODE_CROP, ZOOM_MAX, ZOOM_MIN, canvasDimensions, computeLayout, outputDimensions, panAfterDrag } from './layout.js';
import { drawLayout, encodeCanvas } from './render.js';
import { makeZip } from './zip.js';
import { STRINGS } from './strings.js';

const LANG_KEY = 'lightimage.lang';
const CUSTOM = 'custom';
const MIN_SIZE = 64;
const MAX_SIZE = 8192;
const PREVIEW_WIDTH = 1280;
const THUMB_WIDTH = 160;
const REVOKE_DELAY_MS = 4000;
const DEFAULT_VIEW = Object.freeze({ zoom: ZOOM_MIN, panX: 0, panY: 0 });
const EXPORT_TYPES = { jpeg: { mime: 'image/jpeg', extension: 'jpg' }, png: { mime: 'image/png', extension: 'png' } };
// Formats the browser cannot decode are still accepted, so the user gets a clear message instead of silence.
const IMAGE_NAME = /\.(tiff?|heic|heif|dpx|exr)$/i;

const $ = id => document.getElementById(id);
const toolPanel = $('panel-framelines');
const msg = (key, ...args) => ({ key, args });
let nextId = 1;
let frame = 0;
let drag = null;

let state = {
  lang: 'es',
  items: [],
  selectedId: null,
  formatId: '2.39',
  resolutionId: 'dci4k',
  custom: { width: 4096 },
  mode: MODE_BARS,
  exportFormat: 'jpeg',
  quality: 92,
  exporting: false,
  message: null,
  exportStatus: null
};

const t = (key, ...args) => {
  const value = STRINGS[state.lang][key];
  return typeof value === 'function' ? value(...args) : value;
};
const textOf = message => (message ? t(message.key, ...message.args) : '');

// ---------- State ----------
// Every change builds a new state object; items are replaced, never edited in place.
function update(patch) {
  state = { ...state, ...patch };
  renderAll();
}

function setView(id, patch) {
  state = {
    ...state,
    items: state.items.map(item => (item.id === id ? { ...item, view: { ...item.view, ...patch } } : item))
  };
  // Dragging fires many events per second: redraw once per animation frame.
  if (!frame) frame = requestAnimationFrame(() => { frame = 0; renderAll(); });
}

const selectedItem = () => state.items.find(item => item.id === state.selectedId) ?? null;

// Output width only: the height always follows the 16:9 canvas.
function targetWidth() {
  if (state.resolutionId === CUSTOM) return state.custom.width;
  return RESOLUTIONS.find(resolution => resolution.id === state.resolutionId).width;
}

function layoutFor(item) {
  const { ratio } = findFormat(state.formatId);
  return computeLayout({ mode: state.mode, ratio, width: targetWidth(), source: item.source, ...item.view });
}

function clampSize(value, fallback) {
  if (value === '') return fallback;
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(MAX_SIZE, Math.max(MIN_SIZE, number)) : fallback;
}

// ---------- Import ----------
const isImageFile = file => file.type.startsWith('image/') || IMAGE_NAME.test(file.name);
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });

async function loadItem(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  return { id: nextId++, name: file.name, bitmap, source: { width: bitmap.width, height: bitmap.height }, view: { ...DEFAULT_VIEW } };
}

async function importFiles(fileList) {
  const files = [...fileList].filter(isImageFile).sort(byName);
  const loaded = [];
  let failed = 0;
  for (const file of files) {
    try {
      loaded.push(await loadItem(file));
    } catch (error) {
      console.error('Framelines: could not open', file.name, error);
      failed++;
    }
  }
  update({
    items: [...state.items, ...loaded],
    selectedId: state.selectedId ?? loaded[0]?.id ?? null,
    message: failed ? msg('msgFailed', failed) : null
  });
}

function clearList() {
  state.items.forEach(item => item.bitmap.close());
  update({ items: [], selectedId: null, message: null });
}

// ---------- Export ----------
function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

async function encodeItem(item, { mime, extension }) {
  const layout = layoutFor(item);
  const canvas = drawLayout(document.createElement('canvas'), item.bitmap, layout);
  const blob = await encodeCanvas(canvas, mime, state.quality / 100);
  const name = outputFileName({ name: item.name, formatId: state.formatId, width: layout.width, height: layout.height, extension });
  return { name, data: new Uint8Array(await blob.arrayBuffer()) };
}

async function exportAll() {
  if (!state.items.length || state.exporting) return;
  const type = EXPORT_TYPES[state.exportFormat];
  const { width, height } = outputDimensions({ mode: state.mode, ratio: findFormat(state.formatId).ratio, width: targetWidth() });
  update({ exporting: true, message: null });
  try {
    const files = [];
    for (const [index, item] of state.items.entries()) {
      update({ exportStatus: msg('exportProgress', index + 1, state.items.length) });
      files.push(await encodeItem(item, type));
    }
    if (files.length === 1) {
      download(new Blob([files[0].data], { type: type.mime }), files[0].name);
      update({ exportStatus: msg('exportedOne') });
    } else {
      download(makeZip(files), `framelines_${state.formatId}_${width}x${height}.zip`);
      update({ exportStatus: msg('exportedZip', files.length) });
    }
  } catch (error) {
    console.error('Framelines: export failed', error);
    update({ message: msg('errExport'), exportStatus: null });
  } finally {
    update({ exporting: false });
  }
}

// ---------- Render ----------
function renderAll() {
  renderSettings();
  renderViewControls();
  renderList();
  renderPreview();
  $('notice').hidden = !state.message;
  $('noticeText').textContent = textOf(state.message);
  $('exportStatus').textContent = textOf(state.exportStatus);
}

function renderSettings() {
  $('format').value = state.formatId;
  $('resolution').value = state.resolutionId;
  $('customSize').hidden = state.resolutionId !== CUSTOM;
  $('customWidth').value = state.custom.width;
  $('modeToggle').textContent = t(state.mode === MODE_BARS ? 'modeBars' : 'modeCrop');
  $('modeTip').textContent = t(state.mode === MODE_BARS ? 'modeHintBars' : 'modeHintCrop');
  $('exportFormat').value = state.exportFormat;
  $('quality').value = state.quality;
  $('qualityValue').textContent = state.quality;
  $('qualityRow').hidden = state.exportFormat !== 'jpeg';
  $('count').textContent = state.items.length ? t('imageCount', state.items.length) : '';
  $('clearBtn').disabled = !state.items.length || state.exporting;
  $('exportBtn').disabled = !state.items.length || state.exporting;
  $('exportLabel').textContent = t('exportBtn', t('imageCount', state.items.length));
}

function renderViewControls() {
  const item = selectedItem();
  const zoom = item ? item.view.zoom : ZOOM_MIN;
  $('zoom').value = zoom;
  $('zoom').disabled = !item;
  $('zoomValue').textContent = `${zoom.toFixed(2)}×`;
  $('resetView').disabled = !item;
}

function listItem(item) {
  const layout = layoutFor(item);
  const canvas = drawLayout(document.createElement('canvas'), item.bitmap, layout, THUMB_WIDTH / layout.width);
  const name = Object.assign(document.createElement('span'), { className: 'fl-name', textContent: item.name });
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'fl-item';
  button.setAttribute('aria-pressed', String(item.id === state.selectedId));
  button.append(canvas, name);
  button.addEventListener('click', () => update({ selectedId: item.id }));
  const row = document.createElement('li');
  row.append(button);
  return row;
}

function renderList() {
  $('empty').hidden = state.items.length > 0;
  $('list').replaceChildren(...state.items.map(listItem));
}

function renderPreview() {
  const item = selectedItem();
  const canvas = $('preview');
  canvas.hidden = !item;
  $('previewEmpty').hidden = Boolean(item);
  $('previewInfo').textContent = '';
  if (!item) return;
  const layout = layoutFor(item);
  drawLayout(canvas, item.bitmap, layout, PREVIEW_WIDTH / layout.width);
  $('previewInfo').textContent = `${item.name} · ${layout.width} × ${layout.height} px`;
}

function fillSelects() {
  const option = (value, label) => Object.assign(document.createElement('option'), { value, textContent: label });
  $('format').replaceChildren(...FORMATS.map(format => option(format.id, `${format.id} · ${format.name}`)));
  $('resolution').replaceChildren(
    ...RESOLUTIONS.map(resolution => option(resolution.id, `${resolution.name} · ${resolution.width} × ${canvasDimensions(resolution.width).height}`)),
    option(CUSTOM, t('customSize'))
  );
}

function applyLang() {
  document.documentElement.lang = state.lang;
  toolPanel.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  toolPanel.querySelectorAll('[data-i18n-aria]').forEach(el => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
  toolPanel.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
  document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang)));
  fillSelects();
  renderAll();
}

// ---------- Preview drag ----------
function startDrag(event) {
  const item = selectedItem();
  if (!item || event.button !== 0) return;
  const layout = layoutFor(item);
  const canvas = $('preview');
  canvas.setPointerCapture(event.pointerId);
  drag = {
    id: item.id,
    x: event.clientX,
    y: event.clientY,
    startPanX: item.view.panX,
    startPanY: item.view.panY,
    slackX: layout.image.width - layout.frame.width,
    slackY: layout.image.height - layout.frame.height,
    outputPerPixel: layout.width / canvas.clientWidth
  };
}

function moveDrag(event) {
  if (!drag) return;
  const dx = (event.clientX - drag.x) * drag.outputPerPixel;
  const dy = (event.clientY - drag.y) * drag.outputPerPixel;
  setView(drag.id, {
    panX: panAfterDrag({ startPan: drag.startPanX, deltaPx: dx, slackPx: drag.slackX }),
    panY: panAfterDrag({ startPan: drag.startPanY, deltaPx: dy, slackPx: drag.slackY })
  });
}

function endDrag() {
  drag = null;
}

// ---------- Events ----------
$('addBtn').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', e => { importFiles(e.target.files); e.target.value = ''; });
$('clearBtn').addEventListener('click', clearList);
$('noticeClose').addEventListener('click', () => update({ message: null }));

$('format').addEventListener('change', e => update({ formatId: e.target.value }));
$('resolution').addEventListener('change', e => update({ resolutionId: e.target.value }));
$('customWidth').addEventListener('change', e => update({ custom: { ...state.custom, width: clampSize(e.target.value, state.custom.width) } }));
$('modeToggle').addEventListener('click', () => update({ mode: state.mode === MODE_BARS ? MODE_CROP : MODE_BARS }));

$('zoom').addEventListener('input', e => {
  if (state.selectedId) setView(state.selectedId, { zoom: Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number(e.target.value))) });
});
$('resetView').addEventListener('click', () => {
  if (state.selectedId) setView(state.selectedId, { ...DEFAULT_VIEW });
});

$('exportFormat').addEventListener('change', e => update({ exportFormat: e.target.value }));
$('quality').addEventListener('input', e => update({ quality: Number(e.target.value) }));
$('exportBtn').addEventListener('click', exportAll);

const preview = $('preview');
preview.addEventListener('pointerdown', startDrag);
preview.addEventListener('pointermove', moveDrag);
preview.addEventListener('pointerup', endDrag);
preview.addEventListener('pointercancel', endDrag);

let dragDepth = 0;
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
// Drops belong to whichever tool is on screen; Deliver shows one at a time.
const isActive = () => !toolPanel.hidden;
addEventListener('dragenter', e => {
  if (!hasFiles(e) || !isActive()) return;
  e.preventDefault();
  dragDepth++;
  $('dropOverlay').hidden = false;
});
addEventListener('dragleave', e => {
  if (!hasFiles(e) || !isActive()) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) $('dropOverlay').hidden = true;
});
addEventListener('dragover', e => { if (hasFiles(e) && isActive()) e.preventDefault(); });
addEventListener('drop', e => {
  if (!hasFiles(e) || !isActive()) return;
  e.preventDefault();
  dragDepth = 0;
  $('dropOverlay').hidden = true;
  importFiles(e.dataTransfer.files);
});

document.querySelectorAll('.lang button').forEach(b => b.addEventListener('click', () => {
  state = { ...state, lang: b.dataset.lang };
  try { localStorage.setItem(LANG_KEY, state.lang); } catch {}
  applyLang();
}));

try {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved in STRINGS) state = { ...state, lang: saved };
} catch {}
applyLang();
