import test from 'node:test';
import assert from 'node:assert/strict';
import { imageOutput } from '../src/image-output.js';
test('only still-image inputs follow the selected image format', () => {
  for (const name of ['a.JPG', 'a.jpeg', 'a.png', 'a.webp', 'a.HEIC']) assert.equal(imageOutput(name, 'webp'), 'webp');
  for (const name of ['a.gif', 'a.mp4', 'a.mov']) assert.equal(imageOutput(name, 'webp'), 'original');
  assert.equal(imageOutput('a.png', 'original'), 'original');
});
