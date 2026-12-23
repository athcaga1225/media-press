import test from 'node:test';
import assert from 'node:assert/strict';
import { createChannelPool, poolSize } from '../src/psd-pool.js';

function fakes() {
  const made = [];
  return { made, make: () => { const w = { sent: [], terminated: false, postMessage(m) { this.sent.push(m); }, terminate() { this.terminated = true; } }; made.push(w); return w; } };
}
test('pool leaves one core free and stays bounded', () => {
  assert.deepEqual([undefined, 1, 2, 4, 10, 64].map(poolSize), [1, 1, 1, 3, 6, 6]);
});
test('channels finishing out of order resolve to their own result', async () => {
  const { made, make } = fakes(), pool = createChannelPool('f', 2, make), seen = [];
  const a = pool.run({ offset: 1 }, p => seen.push(p)), b = pool.run({ offset: 2 }), c = pool.run({ offset: 3 });
  const holder = offset => made.find(w => w.sent.at(-1)?.offset === offset);
  const wb = holder(2), wa = holder(1);
  wb.onmessage({ data: { id: wb.sent.at(-1).id, chunks: ['b'] } });
  assert.equal(wb.sent.at(-1).offset, 3, 'a free worker takes the next channel');
  wa.onmessage({ data: { id: wa.sent.at(-1).id, percent: 50 } });
  wa.onmessage({ data: { id: wa.sent.at(-1).id, chunks: ['a'] } });
  wb.onmessage({ data: { id: wb.sent.at(-1).id, error: 'ZIP 截斷' } });
  assert.deepEqual([await a, await b, seen], [['a'], ['b'], [50]]);
  await assert.rejects(c, /ZIP 截斷/);
});
test('a worker that cannot start hands channels back to the caller', async () => {
  const { made, make } = fakes(), pool = createChannelPool('f', 1, make), a = pool.run({}), b = pool.run({});
  made[0].onerror({});
  assert.deepEqual([await a, await b, await pool.run({})], [null, null, null]);
  assert.equal(await createChannelPool('f', 1, () => { throw new Error('blocked'); }).run({}), null);
});
test('closing stops workers and rejects waiting channels', async () => {
  const { made, make } = fakes(), pool = createChannelPool('f', 1, make), a = pool.run({});
  pool.close(new Error('使用者已取消處理'));
  await assert.rejects(a, /取消/); await assert.rejects(pool.run({}), /取消/); assert.ok(made[0].terminated);
});
