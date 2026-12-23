import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// engine.js imports browser-only packages, so evaluate the pure helper on its own.
const source = readFileSync(new URL('../src/engine.js', import.meta.url), 'utf8');
const body = source.match(/export (async function isAnimatedPng[\s\S]*?\n})\n/)[1];
const isAnimatedPng = new Function(`return ${body}`)();
const chunk = (type, size) => { const b = Buffer.alloc(12 + size); b.writeUInt32BE(size); b.write(type, 4, 'latin1'); return b; };
const png = (...chunks) => new Blob([Buffer.alloc(8), ...chunks]);

test('APNG is detected before image data, even after a large profile chunk', async () => {
  assert.equal(await isAnimatedPng(png(chunk('IHDR', 13), chunk('iCCP', 90000), chunk('acTL', 8), chunk('IDAT', 9))), true);
});
test('static, truncated and payload-only matches are not treated as animated', async () => {
  assert.equal(await isAnimatedPng(png(chunk('IHDR', 13), chunk('IDAT', 9), chunk('acTL', 8))), false);
  assert.equal(await isAnimatedPng(new Blob([Buffer.alloc(3)])), false);
});
