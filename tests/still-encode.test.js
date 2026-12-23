import test from 'node:test';
import assert from 'node:assert/strict';
import { fitSize } from '../src/still-encode.js';
import { imagePoolSize } from '../src/psd-pool.js';
test('longest side shrinks proportionally and never enlarges', () => {
  assert.deepEqual(fitSize(4000, 3000, 1920), { width: 1920, height: 1440, resized: true });
  assert.deepEqual(fitSize(3000, 4000, 800), { width: 600, height: 800, resized: true });
  assert.deepEqual(fitSize(800, 600, 1920), { width: 800, height: 600, resized: false });
  assert.deepEqual(fitSize(5000, 4000, 0), { width: 5000, height: 4000, resized: false });
  assert.equal(fitSize(20000, 1, 800).height, 1);
});
test('parallel image jobs are bounded by cores and memory', () => {
  assert.deepEqual([[undefined], [1], [2], [4], [10], [10, 4], [10, 8]].map(a => imagePoolSize(...a)), [2, 1, 2, 3, 4, 2, 4]);
});
