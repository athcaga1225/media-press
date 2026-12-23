import test from 'node:test';
import assert from 'node:assert/strict';
import { isHeicFile, usesDisplayP3 } from '../src/heic.js';
import { cleanSettings } from '../src/saved-settings.js';
import { resultFilename } from '../src/archive.js';

test('HEIC results are renamed to JPG', () => {
  assert.ok(isHeicFile('IMG_1.HEIC') && isHeicFile('a.heif') && !isHeicFile('heic.jpg'));
  assert.equal(resultFilename({ file: { name: 'IMG_1.HEIC' }, result: { format: 'jpg' } }), 'IMG_1.jpg');
});
test('Display P3 profiles are found in UTF-16 ICC descriptions', () => {
  assert.equal(usesDisplayP3(Buffer.from('xxDisplay P3', 'utf16le')), true);
  assert.equal(usesDisplayP3(Buffer.from('sRGB IEC61966')), false);
});
test('stored settings drop unknown or out-of-range values', () => {
  const s = cleanSettings({ compress: { values: { target: '300', unit: '1000', output: 'gif', 'svg-scale': '9', 'svg-width': '50' }, method: 'auto' }, convert: { values: { target: '-1', unit: '1000', output: 'gif' } }, psd: {} });
  assert.deepEqual(s.get('compress'), { values: { unit: '1000', target: '300' }, method: 'auto' });
  assert.deepEqual(s.get('convert'), { values: { output: 'gif' }, method: 'target' });
  assert.equal(s.size, 2);
  assert.equal(cleanSettings(null).size, 0);
});
