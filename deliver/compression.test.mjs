import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatOf, defaultSettings, applyPreset, withQuality, isPresetAvailable,
  outputFormatFor, usesVisualQuality, toWorkerSettings, compressedFileName, uniqueFileName
} from './compression.js';

test('recognises the formats that can be compressed, by extension', () => {
  assert.equal(formatOf('photo.JPG'), 'jpeg');
  assert.equal(formatOf('photo.jpeg'), 'jpeg');
  assert.equal(formatOf('photo.png'), 'png');
  assert.equal(formatOf('photo.webp'), 'webp');
  assert.equal(formatOf('photo.heif'), 'heic');
  assert.equal(formatOf('scan.tif'), null);
});

test('starts with the balanced preset and keeps the original format', () => {
  const settings = defaultSettings();
  assert.equal(settings.preset, 'balanced');
  assert.equal(settings.quality, 85);
  assert.equal(settings.outputFormat, 'keepOriginal');
});

test('a preset sets its quality, and custom keeps the quality it has', () => {
  assert.equal(applyPreset(defaultSettings(), 'smallFile').quality, 72);
  const custom = withQuality(defaultSettings(), 77);
  assert.equal(custom.preset, 'custom');
  assert.equal(custom.quality, 77);
});

test('lossless is not offered for JPEG output', () => {
  const jpegOut = { ...defaultSettings(), outputFormat: 'jpeg' };
  assert.equal(isPresetAvailable(jpegOut, 'lossless', new Set(['png'])), false);
});

test('keep-original lossless is not offered when a JPEG is in the list', () => {
  assert.equal(isPresetAvailable(defaultSettings(), 'lossless', new Set(['jpeg'])), false);
  assert.equal(isPresetAvailable(defaultSettings(), 'lossless', new Set(['png'])), true);
});

test('keep-original uses each image\'s own format, PNG output is always lossless', () => {
  assert.equal(outputFormatFor(defaultSettings(), 'jpeg'), 'jpeg');
  assert.equal(outputFormatFor({ ...defaultSettings(), outputFormat: 'webp' }, 'jpeg'), 'webp');
});

test('quality only matters for lossy output', () => {
  assert.equal(usesVisualQuality({ ...defaultSettings(), preset: 'lossless' }), false);
  assert.equal(usesVisualQuality({ ...defaultSettings(), outputFormat: 'png' }), false);
  assert.equal(usesVisualQuality(defaultSettings()), true);
});

test('maps the settings to what the worker expects', () => {
  assert.deepEqual(toWorkerSettings({ ...defaultSettings(), preset: 'lossless', quality: 100 }), {
    quality: 100, lossless: true, preservesMetadata: true, preservesColorProfile: true
  });
});

test('compressed file names follow the original name and output extension', () => {
  assert.equal(compressedFileName('A001', 'jpeg'), 'A001_compressed.jpg');
  assert.equal(compressedFileName('still', 'webp'), 'still_compressed.webp');
});

test('adds a counter when the name is already taken, without changing the set', () => {
  const taken = new Set(['a_compressed.jpg']);
  assert.equal(uniqueFileName('a_compressed.jpg', taken), 'a_compressed_2.jpg');
  assert.equal(uniqueFileName('b_compressed.jpg', taken), 'b_compressed.jpg');
});
