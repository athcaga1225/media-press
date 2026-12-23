// HEIC / HEIF decoding. Safari decodes natively; other browsers lazily load libheif in a worker.
export const isHeicFile = name => /\.(heic|heif)$/i.test(name);
export const HEIC_PIXEL_LIMIT = 40_000_000;
/** iPhone photos are usually Display P3. Treating those samples as sRGB would visibly dull the colors. */
export function usesDisplayP3(bytes) {
  let text = '';
  for (const byte of bytes) if (byte) text += String.fromCharCode(byte);
  return text.includes('Display P3');
}
let worker;
function stopWorker() { worker?.terminate(); worker = null; }
function decodeInWorker(buffer, signal) {
  worker ||= new Worker(new URL('./heic-worker.js', import.meta.url), { type: 'module' });
  const current = worker;
  return new Promise((resolve, reject) => {
    const finish = (action, value) => {
      signal.removeEventListener('abort', abort); current.onmessage = current.onerror = null; action(value);
    };
    const abort = () => { stopWorker(); finish(reject, new DOMException('處理已停止', 'AbortError')); };
    signal.addEventListener('abort', abort, { once: true });
    current.onerror = () => { stopWorker(); finish(reject, new Error('無法載入 HEIC 解碼工具。請確認網路連線後再試。')); };
    current.onmessage = ({ data }) => {
      if (!data.error) return finish(resolve, data);
      stopWorker();
      finish(reject, new Error(data.error === 'pixels' ? '圖片超過 4,000 萬像素，請改用較小的檔案。' : '無法讀取這個 HEIC 檔案，檔案可能損壞或使用不支援的格式。'));
    };
    current.postMessage({ buffer, pixelLimit: HEIC_PIXEL_LIMIT }, [buffer]);
  });
}
export async function decodeHeic(file, signal) {
  try { return await createImageBitmap(file); } catch {}
  signal.throwIfAborted();
  const wide = usesDisplayP3(new Uint8Array(await file.slice(0, 262144).arrayBuffer()));
  const { width, height, pixels } = await decodeInWorker(await file.arrayBuffer(), signal);
  let image;
  try { image = new ImageData(pixels, width, height, { colorSpace: wide ? 'display-p3' : 'srgb' }); }
  catch { image = new ImageData(pixels, width, height); }
  return createImageBitmap(image);
}
