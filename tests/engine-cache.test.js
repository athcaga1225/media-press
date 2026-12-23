import test from 'node:test';
import assert from 'node:assert/strict';
import { withEngineFile } from '../src/engine-cache.js';

const url = 'https://example.test/engine.bin?v=2', bytes = text => new TextEncoder().encode(text).buffer;
const text = buffer => new TextDecoder().decode(buffer), signal = new AbortController().signal;
function setup(t, entries = {}, { failPut = false } = {}) {
  const map = new Map(Object.entries(entries).map(([k, v]) => [k, new Response(bytes(v))]));
  let downloads = 0;
  const saved = { fetch: globalThis.fetch, caches: Object.getOwnPropertyDescriptor(globalThis, 'caches') };
  globalThis.fetch = async () => { downloads++; return new Response(bytes('good')); };
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: { open: async () => ({
    match: async key => map.get(key)?.clone(), put: async (key, value) => { if (failPut) throw new Error('quota'); map.set(key, value); },
    keys: async () => [...map.keys()].map(key => ({ url: key })), delete: async key => map.delete(key.url || key)
  }) } });
  t.after(() => { globalThis.fetch = saved.fetch; if (saved.caches) Object.defineProperty(globalThis, 'caches', saved.caches); else delete globalThis.caches; });
  return { map, downloads: () => downloads };
}
const use = async buffer => { if (text(buffer) !== 'good') throw new Error('corrupt'); return 'ok'; };

test('engine is downloaded once and older versions are removed', async t => {
  const env = setup(t, { 'https://example.test/engine.bin?v=1': 'old' });
  assert.equal(await withEngineFile(url, signal, use), 'ok');
  assert.equal(await withEngineFile(url, signal, use), 'ok');
  assert.equal(env.downloads(), 1);
  assert.deepEqual([...env.map.keys()], [url]);
});
test('a corrupt stored engine is replaced', async t => {
  const env = setup(t, { [url]: 'broken' });
  assert.equal(await withEngineFile(url, signal, use), 'ok');
  assert.equal(env.downloads(), 1);
  assert.equal(await env.map.get(url).clone().text(), 'good');
});
test('full storage does not stop conversion', async t => {
  const env = setup(t, {}, { failPut: true });
  assert.equal(await withEngineFile(url, signal, use), 'ok');
  assert.equal(env.map.size, 0);
});
