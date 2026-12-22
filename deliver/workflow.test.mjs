import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createItem, markFramed, decline, markCompressed, invalidate,
  exportTarget, canCompress, stemOf
} from './workflow.js';

const file = { name: 'A001.jpg' };

test('a new item starts with no framing, no compression and no question', () => {
  const item = createItem({ id: 1, file, name: 'A001.jpg', format: 'jpeg', canFrame: true });
  assert.equal(item.framed, null);
  assert.equal(item.compressed, null);
  assert.equal(item.pending, false);
});

test('framing an item keeps the original and asks whether to compress', () => {
  const framed = markFramed(createItem({ id: 1, file, name: 'A001.jpg', format: 'jpeg', canFrame: true }), { width: 4096, height: 1714 });
  assert.deepEqual(framed.framed, { width: 4096, height: 1714 });
  assert.equal(framed.pending, true);
  assert.equal(framed.compressed, null);
});

test('answering no clears the question but keeps the framed result to export', () => {
  const framed = markFramed(createItem({ id: 1, file, name: 'A001.jpg', format: 'jpeg', canFrame: true }), { width: 4096, height: 1714 });
  const answered = decline(framed);
  assert.equal(answered.pending, false);
  assert.deepEqual(answered.framed, { width: 4096, height: 1714 });
  assert.equal(exportTarget(answered), 'framed');
});

test('a compressed result replaces the question and is what gets exported', () => {
  const framed = markFramed(createItem({ id: 1, file, name: 'A001.jpg', format: 'jpeg', canFrame: true }), { width: 4096, height: 1714 });
  const done = markCompressed(framed, { name: 'A001_compressed.jpg', blob: 'x', size: 10, original: 30 });
  assert.equal(done.pending, false);
  assert.equal(exportTarget(done), 'compressed');
});

test('changing the framing or compression clears the old results', () => {
  const done = markCompressed(markFramed(createItem({ id: 1, file, name: 'A001.jpg', format: 'jpeg', canFrame: true }), { width: 1, height: 1 }), { name: 'x', blob: 'x', size: 1, original: 2 });
  const stale = invalidate(done);
  assert.equal(stale.framed, null);
  assert.equal(stale.compressed, null);
  assert.equal(stale.pending, false);
  assert.equal(exportTarget(stale), null);
});

test('an item can be compressed without being framed', () => {
  const item = createItem({ id: 1, file, name: 'A001.jpg', format: 'jpeg', canFrame: true });
  const done = markCompressed(item, { name: 'A001_compressed.jpg', blob: 'x', size: 1, original: 2 });
  assert.equal(exportTarget(done), 'compressed');
  assert.equal(done.framed, null);
});

test('only the supported formats can be compressed', () => {
  assert.equal(canCompress(createItem({ id: 1, file, name: 'a.jpg', format: 'jpeg', canFrame: true })), true);
  assert.equal(canCompress(createItem({ id: 2, file, name: 'a.tif', format: null, canFrame: true })), false);
});

test('an item the browser cannot decode cannot be framed', () => {
  assert.equal(createItem({ id: 1, file, name: 'a.jpg', format: 'jpeg', canFrame: false }).canFrame, false);
});

test('stemOf drops the extension and keeps dots inside the name', () => {
  assert.equal(stemOf('A001.C003.jpg'), 'A001.C003');
  assert.equal(stemOf('still'), 'still');
});
