import test from 'node:test';
import assert from 'node:assert/strict';
import { searchQuality, targetBytes, formatBytes } from '../src/search.js';
test('400 KB uses decimal bytes and rejects invalid bounds', () => {
  assert.equal(targetBytes(400, 1000), 400000);
  for (const n of [NaN, Infinity, 0, -1, 100001]) assert.throws(() => targetBytes(n, 1000));
});
test('chooses the highest tested quality below actual byte cap', async () => {
  const result = await searchQuality(async q => ({ size: Math.round(1000 + q * 10000), blob: q }), 4000, .01, 1);
  assert.equal(result.met, true); assert.ok(result.size <= 4000); assert.ok(result.quality > .29);
});
test('impossible cap returns the measured smallest result as unmet', async () => {
  const result = await searchQuality(async q => ({ size: 5000 + q * 1000 }), 4000, 0, 1);
  assert.equal(result.met, false); assert.equal(result.size, 5000);
});
test('already small high-quality encoding is used without unnecessary retries', async () => {
  let calls = 0; const result = await searchQuality(async () => { calls++; return { size: 500 }; }, 1000, 0, 1);
  assert.equal(calls, 1); assert.equal(result.met, true);
});

test('adaptive file sizes use decimal units and trim trailing zeros', () => {
  for (const [bytes,label] of [[0,'0 KB'],[150000,'150 KB'],[999000,'999 KB'],[1000000,'1 MB'],[57450000,'57.45 MB'],[999560000,'999.56 MB'],[1000000000,'1 GB'],[1021130000,'1.02 GB'],[6040560000,'6.04 GB'],[12580320000,'12.58 GB']]) assert.equal(formatBytes(bytes),label);
});
