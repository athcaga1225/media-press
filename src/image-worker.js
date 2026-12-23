import { encodeStill } from './still-encode.js';
// Stopping terminates the whole worker, so jobs here never need their own abort signal.
const signal = new AbortController().signal;
self.onmessage = async ({ data: { id, file, options } }) => {
  try { self.postMessage({ id, chunks: await encodeStill(file, options, signal) }); }
  catch (error) { self.postMessage({ id, error: error?.message || '無法完成處理。' }); }
};
