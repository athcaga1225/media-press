// Shrinks one layer channel off the main thread. Same decoder, resampler and encoder as the inline path.
import { cachedSource, streamPlane, zipRows } from './psd-engine.js';
self.onmessage = async ({ data: { id, file, offset, bytes, w, h, nw, nh } }) => {
  const source = cachedSource(file.slice(offset, offset + bytes));
  try {
    const chunks = [];
    await zipRows(push => streamPlane(source, w, h, nw, nh, 4, push, percent => self.postMessage({ id, percent })), async chunk => { chunks.push(chunk); });
    self.postMessage({ id, chunks }, [...new Set(chunks.map(chunk => chunk.buffer))]);
  } catch (error) { self.postMessage({ id, error: error?.message || String(error) }); }
  finally { source.clear(); }
};
