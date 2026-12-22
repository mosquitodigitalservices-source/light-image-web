// Deliver: one list of images. Each image can be framed, then compressed, then exported.
// Compression also works on images that were never framed. State is replaced, never edited in place.
import { FORMATS, RESOLUTIONS, findFormat, outputFileName } from '../framelines/formats.js';
import { MODE_BARS, MODE_CROP, ZOOM_MAX, ZOOM_MIN, canvasDimensions, computeLayout, panAfterDrag } from '../framelines/layout.js';
import { drawLayout, encodeCanvas } from '../framelines/render.js';
import { makeZip } from '../framelines/zip.js';
import { STRINGS } from './strings.js';
import { createItem, markFramed, decline, markCompressed, invalidate, exportTarget, canCompress, stemOf } from './workflow.js';
import {
  formatOf, defaultSettings, applyPreset, withQuality, isPresetAvailable, outputFormatFor,
  usesVisualQuality, toWorkerSettings, compressedFileName, uniqueFileName, createCompressor,
  MIME_TYPES, WORKER_COUNT
} from './compression.js';
import * as folder from './destination.js';

const LANG_KEY = 'lightimage.lang';
const CUSTOM = 'custom';
const MIN_SIZE = 64;
const MAX_SIZE = 8192;
const PREVIEW_WIDTH = 1280;
const THUMB_WIDTH = 160;
const REVOKE_DELAY_MS = 4000;
const DEFAULT_VIEW = Object.freeze({ zoom: ZOOM_MIN, panX: 0, panY: 0 });
const EXPORT_TYPES = { jpeg: { mime: 'image/jpeg', extension: 'jpg' }, png: { mime: 'image/png', extension: 'png' } };
const FORMAT_NAMES = { jpeg: 'JPEG', png: 'PNG', webp: 'WebP', heic: 'HEIC' };
// Formats the compressor can write. A framed image is encoded from PNG, so keep-original falls back to JPEG otherwise.
const WRITABLE = new Set(['jpeg', 'png', 'webp']);
const PILL_CLASS = { compress: 'processing', failed: 'failed', completed: 'completed' };
const IMAGE_NAME = /\.(tiff?|heic|heif|dpx|exr|jpe?g|png|webp)$/i;

const $ = id => document.getElementById(id);
let nextId = 1;
let rafId = 0;
let drag = null;
let dragDepth = 0;

let state = {
  lang: 'es',
  items: [],
  selectedId: null,
  frame: { formatId: '2.39', resolutionId: 'dci4k', custom: { width: 4096 }, mode: MODE_BARS },
  settings: defaultSettings(),
  exportFormat: 'jpeg',
  exportQuality: 92,
  folder: null,
  folderCancelled: false,
  busy: null,
  progress: { done: 0, total: 0 },
  message: null,
  exportStatus: ''
};

const t = (key, ...args) => {
  const value = STRINGS[state.lang][key];
  return typeof value === 'function' ? value(...args) : value;
};
const errText = ({ key, args = [] }) => {
  const fn = STRINGS[state.lang][`err_${key}`];
  return fn ? fn(...args) : t('err_failed', args[0] ?? key);
};
const bytes = n => {
  if (n < 1000) return `${n} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = n, unit = -1;
  do { value /= 1000; unit++; } while (value >= 1000 && unit < units.length - 1);
  return `${value.toLocaleString(state.lang, { maximumFractionDigits: value < 10 ? 1 : 0 })} ${units[unit]}`;
};
const percent = value => `${value.toLocaleString(state.lang, { maximumFractionDigits: 1 })} %`;

// ---------- State ----------
function update(patch) {
  state = { ...state, ...patch };
  renderAll();
}

function replaceItem(id, change) {
  state = { ...state, items: state.items.map(item => (item.id === id ? change(item) : item)) };
}

const findItem = id => state.items.find(item => item.id === id) ?? null;
const selectedItem = () => findItem(state.selectedId);
const sourceFormats = () => new Set(state.items.map(item => item.format).filter(Boolean));
const compressible = item => Boolean(item.framed) || canCompress(item);

// Changing framing settings makes every framed image out of date.
function setFrame(patch) {
  state = { ...state, frame: { ...state.frame, ...patch }, items: state.items.map(invalidate) };
  renderAll();
}

// Changing compression settings makes every compressed file out of date; framed images stay framed.
function setSettings(settings) {
  state = { ...state, settings, items: state.items.map(item => ({ ...item, compressed: null })) };
  renderAll();
}

// Dragging or zooming one image makes only that image's framed result out of date.
function setView(id, patch) {
  replaceItem(id, item => ({ ...invalidate(item), view: { ...item.view, ...patch } }));
  if (!rafId) rafId = requestAnimationFrame(() => { rafId = 0; renderAll(); });
}

function targetWidth() {
  if (state.frame.resolutionId === CUSTOM) return state.frame.custom.width;
  return RESOLUTIONS.find(resolution => resolution.id === state.frame.resolutionId).width;
}

function layoutFor(item) {
  const { ratio } = findFormat(state.frame.formatId);
  return computeLayout({ mode: state.frame.mode, ratio, width: targetWidth(), source: item.source, ...item.view });
}

function clampSize(value, fallback) {
  const number = Math.round(Number(value));
  if (value === '' || !Number.isFinite(number)) return fallback;
  return Math.min(MAX_SIZE, Math.max(MIN_SIZE, number));
}

// ---------- Import ----------
const isImage = file => Boolean(formatOf(file.name)) || IMAGE_NAME.test(file.name) || file.type.startsWith('image/');
const keyOf = file => `${file.webkitRelativePath || file.name}|${file.size}|${file.lastModified}`;
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });

async function loadItem(file, key) {
  const format = formatOf(file.name);
  let bitmap = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bitmap = null;
  }
  const item = createItem({ id: nextId++, file, name: file.name, format, canFrame: Boolean(bitmap) });
  return {
    ...item,
    key,
    size: file.size,
    bitmap,
    source: bitmap ? { width: bitmap.width, height: bitmap.height } : null,
    view: { ...DEFAULT_VIEW },
    busy: null,
    error: null
  };
}

async function importFiles(fileList) {
  const known = new Set(state.items.map(item => item.key));
  const files = [...fileList].filter(file => !file.name.startsWith('.')).sort(byName);
  const loaded = [];
  const counts = { unsupported: 0, duplicates: 0 };
  for (const file of files) {
    const key = keyOf(file);
    if (!file.size || !isImage(file)) counts.unsupported++;
    else if (known.has(key)) counts.duplicates++;
    else {
      known.add(key);
      const item = await loadItem(file, key);
      if (item.canFrame || item.format) loaded.push(item);
      else counts.unsupported++;
    }
  }
  const parts = [];
  if (counts.unsupported) parts.push(t('msgUnsupported', counts.unsupported));
  if (counts.duplicates) parts.push(t('msgDuplicates', counts.duplicates));
  state = {
    ...state,
    items: [...state.items, ...loaded],
    selectedId: state.selectedId ?? loaded[0]?.id ?? null,
    message: parts.length ? { kind: 'information', text: parts.join(' ') } : state.message
  };
  renderAll();
}

const fileOf = entry => new Promise((resolve, reject) => entry.file(resolve, reject));

// readEntries returns its entries in batches; an empty batch means the folder is done.
async function readAllEntries(reader) {
  const all = [];
  for (;;) {
    const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) return all;
    all.push(...batch);
  }
}

// Files of a dropped folder: its own files only, not its subfolders (like the compressor).
async function filesFromDrop(dataTransfer) {
  const entries = [...dataTransfer.items].map(item => item.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return [...dataTransfer.files];
  const out = [];
  for (const entry of entries) {
    if (entry.isFile) out.push(await fileOf(entry));
    else if (entry.isDirectory) {
      for (const child of await readAllEntries(entry.createReader())) {
        if (child.isFile) out.push(await fileOf(child));
      }
    }
  }
  return out;
}

function clearList() {
  if (state.busy) return;
  state.items.forEach(item => item.bitmap?.close());
  update({ items: [], selectedId: null, message: null, progress: { done: 0, total: 0 } });
}

// ---------- Framing ----------
// Framing records the size and asks whether to compress. The pixels are drawn only when they are needed.
function frameItem(id) {
  const item = findItem(id);
  if (!item?.canFrame || state.busy) return;
  const layout = layoutFor(item);
  replaceItem(id, current => ({ ...markFramed(current, layout), error: null }));
  renderAll();
}

function frameAll() {
  state.items.filter(item => item.canFrame).forEach(item => frameItem(item.id));
}

// Frames every image, then compresses every image that can be compressed (framed or original).
function frameAndCompressAll() {
  frameAll();
  compressItems(state.items.filter(compressible).map(item => item.id));
}

// The framed image at the current framing, encoded as `mime`.
function renderFramed(item, mime, quality = 1) {
  return encodeCanvas(drawLayout(document.createElement('canvas'), item.bitmap, layoutFor(item)), mime, quality);
}

function framedName(item, extension) {
  return outputFileName({ name: item.name, formatId: state.frame.formatId, width: item.framed.width, height: item.framed.height, extension });
}

// ---------- Compression ----------
const framedSource = item => (WRITABLE.has(item.format) ? item.format : 'jpeg');

// Compresses the framed image when there is one (PNG, so nothing is lost before the real encode), else the original.
async function compressOne(pool, index, item, settings) {
  const framed = Boolean(item.framed);
  const input = framed ? await renderFramed(item, 'image/png') : item.file;
  const inputName = framed ? framedName(item, 'png') : item.name;
  const sourceFormat = framed ? 'png' : item.format;
  const outputFormat = outputFormatFor(state.settings, framed ? framedSource(item) : item.format);
  const res = await pool.run(index, { file: new File([input], inputName, { type: input.type }), sourceFormat, outputFormat, settings });
  if (!res.ok) return { error: { key: res.key, args: res.args } };
  return {
    outputFormat,
    name: compressedFileName(stemOf(inputName), outputFormat),
    output: res.output,
    original: input.size,
    width: res.width,
    height: res.height
  };
}

async function compressItems(ids) {
  const items = state.items.filter(item => ids.includes(item.id) && compressible(item));
  if (!items.length || state.busy || !(await ensureFolderAccess())) return;

  const settings = toWorkerSettings(state.settings);
  const pool = createCompressor(Math.min(WORKER_COUNT, items.length));
  const queued = items.map(item => item.id);
  const reserved = new Set();
  let done = 0;
  state = {
    ...state,
    busy: 'compress',
    message: null,
    progress: { done: 0, total: items.length },
    items: state.items.map(item => (queued.includes(item.id) ? { ...item, busy: 'compress', error: null } : item))
  };
  renderAll();

  const runLane = async index => {
    for (let next = queued.shift(); next !== undefined; next = queued.shift()) {
      const item = findItem(next);
      const result = await compressOne(pool, index, item, settings);
      if (result.error) replaceItem(next, current => ({ ...current, busy: null, error: result.error }));
      else {
        const name = uniqueFileName(result.name, reserved);
        reserved.add(name);
        const blob = new Blob([result.output], { type: MIME_TYPES[result.outputFormat] });
        replaceItem(next, current => ({
          ...markCompressed(current, { name, blob, size: blob.size, original: result.original, width: result.width, height: result.height }),
          busy: null,
          error: null
        }));
      }
      done++;
      update({ progress: { done, total: items.length } });
    }
  };
  await Promise.all(Array.from({ length: pool.size }, (_, index) => runLane(index)));
  pool.close();

  const failed = state.items.filter(item => ids.includes(item.id) && item.error).length;
  update({
    busy: null,
    message: failed ? { kind: 'error', text: t('msgFailed', failed) } : { kind: 'success', text: t('msgDone', items.length) }
  });
}

// "¿Quieres comprimir?" → Sí: compress the framed image. No: keep it framed and export it as is.
const answerYes = id => compressItems([id]);
function answerNo(id) {
  replaceItem(id, decline);
  renderAll();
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

// Asks for write permission again if the browser dropped it. Must run from a click, before any await.
async function ensureFolderAccess() {
  if (!folder.folderSupported || !state.folder || state.folder.permission === 'granted') return true;
  const permission = await folder.ensurePermission(state.folder).catch(() => 'denied');
  state = { ...state, folder: { ...state.folder, permission } };
  if (permission === 'granted') return true;
  update({ message: { kind: 'error', text: t('msgAccess') } });
  return false;
}

// One entry per image with a result: the compressed file, or the framed image in the export format.
async function entriesFor(items) {
  const entries = [];
  for (const item of items) {
    const target = exportTarget(item);
    if (target === 'compressed') entries.push({ name: item.compressed.name, blob: item.compressed.blob });
    if (target === 'framed') {
      const type = EXPORT_TYPES[state.exportFormat];
      const blob = await renderFramed(item, type.mime, state.exportQuality / 100);
      entries.push({ name: framedName(item, type.extension), blob });
    }
  }
  return entries;
}

async function saveToFolder(entries) {
  const taken = await folder.listNames(state.folder);
  for (const [index, entry] of entries.entries()) {
    const name = uniqueFileName(entry.name, taken);
    taken.add(name);
    await folder.writeFile(state.folder, name, entry.blob);
    update({ progress: { done: index + 1, total: entries.length } });
  }
}

async function exportEntries(entries) {
  if (!entries.length || state.busy) return;
  update({ busy: 'export', progress: { done: 0, total: entries.length }, message: null, exportStatus: '' });
  try {
    if (state.folder) {
      await saveToFolder(entries);
      update({ exportStatus: t('msgSaved', entries.length) });
    } else if (entries.length === 1) {
      download(entries[0].blob, entries[0].name);
      update({ exportStatus: t('msgSaved', 1) });
    } else {
      const files = await Promise.all(entries.map(async entry => ({ name: entry.name, data: new Uint8Array(await entry.blob.arrayBuffer()) })));
      download(makeZip(files), 'deliver.zip');
      update({ exportStatus: t('msgZip', entries.length) });
    }
  } catch (error) {
    console.error('Deliver: export failed', error);
    update({ message: { kind: 'error', text: t('errExport') } });
  } finally {
    update({ busy: null, progress: { done: 0, total: 0 } });
  }
}

async function exportItem(id) {
  const item = findItem(id);
  if (!item || !(await ensureFolderAccess())) return;
  await exportEntries(await entriesFor([item]));
}

async function exportAll() {
  if (!(await ensureFolderAccess())) return;
  await exportEntries(await entriesFor(state.items));
}

// ---------- Folder ----------
async function chooseFolder() {
  try {
    state = { ...state, folder: await folder.chooseFolder(), folderCancelled: false };
  } catch (error) {
    state = error.name === 'AbortError'
      ? { ...state, folderCancelled: true }
      : { ...state, message: { kind: 'error', text: t('msgAccess') } };
  }
  renderAll();
}

// ---------- Render ----------
function renderAll() {
  renderSettings();
  renderList();
  renderPreview();
  renderFolder();
  renderBatch();
  renderMessage();
  $('exportStatus').textContent = state.exportStatus;
  $('progCount').textContent = state.progress.total ? t('ofTotal', state.progress.done, state.progress.total) : '';
  $('progressFill').style.width = state.progress.total ? `${(state.progress.done / state.progress.total) * 100}%` : '0%';
}

function renderMessage() {
  $('banner').hidden = !state.message;
  $('banner').className = `banner ${state.message?.kind ?? ''}`.trim();
  $('bannerText').textContent = state.message?.text ?? '';
}

function renderSettings() {
  const { frame: fr, settings: s } = state;
  $('format').value = fr.formatId;
  $('resolution').value = fr.resolutionId;
  $('customSize').hidden = fr.resolutionId !== CUSTOM;
  $('customWidth').value = fr.custom.width;
  $('modeToggle').textContent = t(fr.mode === MODE_BARS ? 'modeBars' : 'modeCrop');
  $('modeTip').textContent = t(fr.mode === MODE_BARS ? 'modeHintBars' : 'modeHintCrop');
  $('count').textContent = state.items.length ? t('imageCount', state.items.length) : '';

  const formats = sourceFormats();
  const preset = $('preset');
  for (const option of preset.options) {
    option.disabled = !isPresetAvailable(s, option.value, formats);
    option.hidden = option.value === 'custom' && s.preset !== 'custom';
  }
  preset.value = s.preset;
  $('presetSummary').textContent = t(`sum_${s.preset}`, s.quality);
  $('preservesMetadata').checked = s.preservesMetadata;
  $('preservesColorProfile').checked = s.preservesColorProfile;
  const visual = usesVisualQuality(s);
  $('compQuality').value = s.quality;
  $('compQuality').disabled = !visual;
  $('compQualityBox').classList.toggle('disabled', !visual);
  $('qualityLabel').textContent = visual ? t('qualityLabel', s.quality) : t('sum_lossless');
  $('outputFormat').value = s.outputFormat;
  $('heicNote').hidden = s.outputFormat !== 'heic';

  $('exportFormat').value = state.exportFormat;
  $('exportQuality').value = state.exportQuality;
  $('exportQualityValue').textContent = state.exportQuality;
  $('exportQualityRow').hidden = state.exportFormat !== 'jpeg';

  const zoom = selectedItem()?.view.zoom ?? ZOOM_MIN;
  $('zoom').value = zoom;
  $('zoom').disabled = !selectedItem()?.bitmap;
  $('resetView').disabled = !selectedItem()?.bitmap;
  $('zoomValue').textContent = `${zoom.toFixed(2)}×`;
  $('empty').hidden = state.items.length > 0;
}

function renderFolder() {
  const button = $('destBtn');
  button.hidden = !folder.folderSupported;
  if (!folder.folderSupported) {
    $('destInfo').textContent = t('destZipOnly');
    $('destHint').hidden = true;
    return;
  }
  const info = $('destInfo');
  if (!state.folder) {
    info.textContent = t('destNone');
    $('destBtnLabel').textContent = t('chooseDest');
  } else {
    const needsAccess = state.folder.permission !== 'granted';
    const name = Object.assign(document.createElement('strong'), { textContent: state.folder.name });
    info.replaceChildren(`${t('destLabel')}: `, name, needsAccess ? ` — ${t('destNeedsAccess')}` : '');
    $('destBtnLabel').textContent = needsAccess ? t('grantDest') : t('changeDest');
  }
  const hint = $('destHint');
  hint.hidden = Boolean(state.folder);
  hint.textContent = state.folderCancelled ? t('destHintCancelled') : t('destHint');
  hint.classList.toggle('warn', state.folderCancelled);
}

function renderBatch() {
  const busy = Boolean(state.busy);
  const selected = selectedItem();
  $('frameSelectedBtn').disabled = busy || !selected?.canFrame;
  $('compressSelectedBtn').disabled = busy || !selected || !compressible(selected);
  $('exportSelectedBtn').disabled = busy || !selected || !exportTarget(selected);
  $('frameAllBtn').disabled = busy || !state.items.some(item => item.canFrame);
  $('compressAllBtn').disabled = busy || !state.items.some(compressible);
  $('frameAndCompressAllBtn').disabled = busy || !state.items.some(item => item.canFrame || compressible(item));
  $('exportAllBtn').disabled = busy || !state.items.some(exportTarget);
  $('clearBtn').disabled = busy || !state.items.length;
  $('addBtn').disabled = busy;
  $('addFolderBtn').disabled = busy;
}

function statusOf(item) {
  if (item.busy) return t('st_compressing');
  if (item.error) return t('st_error');
  if (item.compressed) return t('st_compressed');
  if (item.framed) return t('st_framed');
  return t('st_ready');
}

function thumbnail(item) {
  if (!item.bitmap) return Object.assign(document.createElement('span'), { className: 'dv-thumb-empty' });
  const layout = layoutFor(item);
  return drawLayout(document.createElement('canvas'), item.bitmap, layout, THUMB_WIDTH / layout.width);
}

function metaLine(item) {
  const parts = [FORMAT_NAMES[item.format] ?? item.name.split('.').pop().toUpperCase()];
  if (item.framed) parts.push(`${item.framed.width} × ${item.framed.height} px`);
  if (!item.compressed) return [...parts, bytes(item.size)].join(' · ');
  const { original, size } = item.compressed;
  parts.push(t('sizeLine', bytes(original), bytes(size), percent((original - size) / original * 100)));
  return parts.join(' · ');
}

function actionButton(label, onClick, { primary = false, disabled = false } = {}) {
  const button = Object.assign(document.createElement('button'), { type: 'button', className: primary ? 'btn primary' : 'btn', textContent: label, disabled });
  button.addEventListener('click', onClick);
  return button;
}

function pillClass(item) {
  if (item.busy) return PILL_CLASS.compress;
  if (item.error) return PILL_CLASS.failed;
  if (item.compressed) return PILL_CLASS.completed;
  return '';
}

function listItem(item) {
  const row = document.createElement('li');
  row.className = `dv-row${item.id === state.selectedId ? ' is-selected' : ''}`;
  row.dataset.id = item.id;

  const select = Object.assign(document.createElement('button'), { type: 'button', className: 'dv-select' });
  select.setAttribute('aria-pressed', String(item.id === state.selectedId));
  select.addEventListener('click', () => update({ selectedId: item.id }));
  const info = Object.assign(document.createElement('span'), { className: 'dv-info' });
  info.append(
    Object.assign(document.createElement('strong'), { textContent: item.name }),
    Object.assign(document.createElement('span'), { className: 'dv-meta', textContent: metaLine(item) })
  );
  const pill = Object.assign(document.createElement('span'), { className: `pill ${pillClass(item)}`, textContent: statusOf(item) });
  if (item.error) pill.title = errText(item.error);
  select.append(thumbnail(item), info, pill);
  row.append(select);

  const actions = Object.assign(document.createElement('div'), { className: 'dv-actions' });
  const busy = Boolean(state.busy);
  if (item.pending) {
    actions.append(
      Object.assign(document.createElement('span'), { className: 'dv-question', textContent: t('askCompress') }),
      actionButton(t('yes'), () => answerYes(item.id), { primary: true, disabled: busy }),
      actionButton(t('no'), () => answerNo(item.id), { disabled: busy })
    );
  } else {
    actions.append(
      actionButton(t('rowFrame'), () => frameItem(item.id), { disabled: busy || !item.canFrame }),
      actionButton(t('rowCompress'), () => compressItems([item.id]), { disabled: busy || !compressible(item) }),
      actionButton(t('rowExport'), () => exportItem(item.id), { primary: true, disabled: busy || !exportTarget(item) })
    );
  }
  row.append(actions);
  return row;
}

function renderList() {
  $('list').replaceChildren(...state.items.map(listItem));
}

function renderPreview() {
  const item = selectedItem();
  const shown = Boolean(item?.bitmap);
  $('preview').hidden = !shown;
  $('previewEmpty').hidden = shown;
  $('ask').hidden = !item?.pending;
  $('previewInfo').textContent = '';
  if (!shown) return;
  const layout = layoutFor(item);
  drawLayout($('preview'), item.bitmap, layout, PREVIEW_WIDTH / layout.width);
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
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
  document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
  document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang)));
  fillSelects();
  renderAll();
}

// ---------- Preview drag ----------
function startDrag(event) {
  const item = selectedItem();
  if (!item?.bitmap || event.button !== 0) return;
  const preview = $('preview');
  const layout = layoutFor(item);
  preview.setPointerCapture(event.pointerId);
  drag = {
    id: item.id,
    x: event.clientX,
    y: event.clientY,
    startPanX: item.view.panX,
    startPanY: item.view.panY,
    slackX: layout.image.width - layout.frame.width,
    slackY: layout.image.height - layout.frame.height,
    outputPerPixel: layout.width / preview.clientWidth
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
const hasFiles = event => [...(event.dataTransfer?.types || [])].includes('Files');

$('addBtn').addEventListener('click', () => $('fileInput').click());
$('addFolderBtn').addEventListener('click', () => $('folderInput').click());
$('fileInput').addEventListener('change', event => { importFiles(event.target.files); event.target.value = ''; });
$('folderInput').addEventListener('change', event => {
  importFiles([...event.target.files].filter(file => file.webkitRelativePath.split('/').length === 2));
  event.target.value = '';
});
$('clearBtn').addEventListener('click', clearList);
$('bannerClose').addEventListener('click', () => update({ message: null }));

$('format').addEventListener('change', event => setFrame({ formatId: event.target.value }));
$('resolution').addEventListener('change', event => setFrame({ resolutionId: event.target.value }));
$('customWidth').addEventListener('change', event => setFrame({ custom: { width: clampSize(event.target.value, state.frame.custom.width) } }));
$('modeToggle').addEventListener('click', () => setFrame({ mode: state.frame.mode === MODE_BARS ? MODE_CROP : MODE_BARS }));
$('frameAllBtn').addEventListener('click', frameAll);
$('frameSelectedBtn').addEventListener('click', () => { if (state.selectedId) frameItem(state.selectedId); });
$('compressSelectedBtn').addEventListener('click', () => { if (state.selectedId) compressItems([state.selectedId]); });
$('frameAndCompressAllBtn').addEventListener('click', frameAndCompressAll);

$('preset').addEventListener('change', event => setSettings(applyPreset(state.settings, event.target.value)));
$('compQuality').addEventListener('input', event => setSettings(withQuality(state.settings, Number(event.target.value))));
$('preservesMetadata').addEventListener('change', event => setSettings({ ...state.settings, preservesMetadata: event.target.checked }));
$('preservesColorProfile').addEventListener('change', event => setSettings({ ...state.settings, preservesColorProfile: event.target.checked }));
$('outputFormat').addEventListener('change', event => {
  const outputFormat = event.target.value;
  let settings = { ...state.settings, outputFormat };
  if (outputFormat === 'png') settings = applyPreset(settings, 'lossless');
  else if (outputFormat === 'jpeg' && settings.preset === 'lossless') settings = applyPreset(settings, 'balanced');
  setSettings(settings);
});
$('compressAllBtn').addEventListener('click', () => compressItems(state.items.filter(compressible).map(item => item.id)));

$('destBtn').addEventListener('click', () => {
  if (state.folder && state.folder.permission !== 'granted') ensureFolderAccess();
  else chooseFolder();
});
$('exportFormat').addEventListener('change', event => update({ exportFormat: event.target.value }));
$('exportQuality').addEventListener('input', event => update({ exportQuality: Number(event.target.value) }));
$('exportSelectedBtn').addEventListener('click', () => { if (state.selectedId) exportItem(state.selectedId); });
$('exportAllBtn').addEventListener('click', exportAll);

$('askYes').addEventListener('click', () => { if (state.selectedId) answerYes(state.selectedId); });
$('askNo').addEventListener('click', () => { if (state.selectedId) answerNo(state.selectedId); });

$('zoom').addEventListener('input', event => {
  if (state.selectedId) setView(state.selectedId, { zoom: Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number(event.target.value))) });
});
$('resetView').addEventListener('click', () => {
  if (state.selectedId) setView(state.selectedId, { ...DEFAULT_VIEW });
});

const preview = $('preview');
preview.addEventListener('pointerdown', startDrag);
preview.addEventListener('pointermove', moveDrag);
preview.addEventListener('pointerup', endDrag);
preview.addEventListener('pointercancel', endDrag);

addEventListener('dragenter', event => {
  if (!hasFiles(event) || state.busy) return;
  event.preventDefault();
  dragDepth++;
  $('dropOverlay').hidden = false;
});
addEventListener('dragleave', event => {
  if (!hasFiles(event)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) $('dropOverlay').hidden = true;
});
addEventListener('dragover', event => { if (hasFiles(event)) event.preventDefault(); });
addEventListener('drop', async event => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth = 0;
  $('dropOverlay').hidden = true;
  if (!state.busy) importFiles(await filesFromDrop(event.dataTransfer));
});

document.querySelectorAll('.lang button').forEach(button => button.addEventListener('click', () => {
  state = { ...state, lang: button.dataset.lang };
  try { localStorage.setItem(LANG_KEY, state.lang); } catch {}
  applyLang();
}));

try {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved in STRINGS) state = { ...state, lang: saved };
} catch {}
state = { ...state, folder: await folder.restoreFolder() };
applyLang();
