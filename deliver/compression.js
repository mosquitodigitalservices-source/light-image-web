// Compression rules (presets, formats, file names) and the worker that does the work.
// The worker itself lives in compressor/worker.js; this module only decides what to ask for.

export const PRESET_QUALITY = { lossless: 100, highQuality: 92, balanced: 85, smallFile: 72 };
export const EXTENSIONS = { jpeg: 'jpg', png: 'png', webp: 'webp', heic: 'heic' };
export const MIME_TYPES = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic' };
export const MIN_QUALITY = 60;
export const MAX_QUALITY = 100;
export const WORKER_COUNT = 3;

const SUPPORTED = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', webp: 'webp', heic: 'heic', heif: 'heic' };

export function formatOf(name) {
  const extension = name.split('.').pop().toLowerCase();
  return SUPPORTED[extension] ?? null;
}

export function defaultSettings() {
  return { preset: 'balanced', quality: PRESET_QUALITY.balanced, preservesMetadata: true, preservesColorProfile: true, outputFormat: 'keepOriginal' };
}

export function applyPreset(settings, preset) {
  return preset in PRESET_QUALITY ? { ...settings, preset, quality: PRESET_QUALITY[preset] } : { ...settings, preset };
}

export function withQuality(settings, quality) {
  const clamped = Math.min(MAX_QUALITY, Math.max(MIN_QUALITY, quality));
  return { ...settings, preset: 'custom', quality: clamped };
}

// Lossless is not offered for JPEG output, nor for "keep original" when a JPEG is in the list.
export function isPresetAvailable(settings, preset, sourceFormats) {
  if (preset !== 'lossless') return true;
  if (settings.outputFormat === 'jpeg') return false;
  if (settings.outputFormat === 'keepOriginal') return !sourceFormats.has('jpeg');
  return true;
}

export function outputFormatFor(settings, sourceFormat) {
  return settings.outputFormat === 'keepOriginal' ? sourceFormat : settings.outputFormat;
}

export function usesVisualQuality(settings) {
  return settings.preset !== 'lossless' && settings.outputFormat !== 'png';
}

export function toWorkerSettings(settings) {
  return {
    quality: settings.quality,
    lossless: settings.preset === 'lossless',
    preservesMetadata: settings.preservesMetadata,
    preservesColorProfile: settings.preservesColorProfile
  };
}

export function compressedFileName(stem, format) {
  return `${stem}_compressed.${EXTENSIONS[format]}`;
}

// Adds _2, _3… before the extension when a name is taken. Does not modify `taken`; the caller adds the result.
export function uniqueFileName(name, taken) {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf('.');
  const stem = dot === -1 ? name : name.slice(0, dot);
  const extension = dot === -1 ? '' : name.slice(dot);
  for (let n = 2; ; n++) {
    const candidate = `${stem}_${n}${extension}`;
    if (!taken.has(candidate)) return candidate;
  }
}

// A pool of compression workers. Each job goes to the worker `index` the caller picks.
export function createCompressor(count = WORKER_COUNT) {
  const workers = Array.from({ length: count }, () => new Worker(new URL('../compressor/worker.js', import.meta.url), { type: 'module' }));
  const pending = new Map();
  let seq = 0;
  workers.forEach(worker => {
    worker.onmessage = ({ data }) => { pending.get(data.id)?.(data); pending.delete(data.id); };
    worker.onerror = event => {
      event.preventDefault();
      for (const [id, resolve] of pending) resolve({ id, ok: false, key: 'failed', args: [event.message || 'worker error'] });
      pending.clear();
    };
  });
  return {
    size: count,
    run(index, job) {
      const id = ++seq;
      return new Promise(resolve => {
        pending.set(id, resolve);
        workers[index].postMessage({ id, ...job });
      });
    },
    close() { workers.forEach(worker => worker.terminate()); }
  };
}
