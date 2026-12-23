// Still-image decoding, optional downscaling and JPG / WebP size search. Shared by the page and its workers.
import { searchQuality } from './search.js';
import { decodeHeic, isHeicFile } from './heic.js';
export const PIXEL_LIMIT = 40_000_000;
const RESIZED_MAX_QUALITY = .92;
/** Fit within maxSide without ever enlarging. */
export function fitSize(width, height, maxSide = 0) {
  const longest = Math.max(width, height);
  if (!maxSide || longest <= maxSide) return { width, height, resized: false };
  const scale = maxSide / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)), resized: true };
}
const makeCanvas = (width, height) => typeof document === 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
export const canvasBlob = (canvas, type, quality) => canvas.convertToBlob ? canvas.convertToBlob({ type, quality }) : new Promise(resolve => canvas.toBlob(resolve, type, quality));
export async function drawStill(file, { background = null, maxSide = 0 } = {}, signal) {
  const image = await (isHeicFile(file.name) ? decodeHeic(file, signal) : createImageBitmap(file));
  try {
    signal.throwIfAborted();
    if (image.width * image.height > PIXEL_LIMIT) throw new Error('圖片超過 4,000 萬像素，請改用較小的檔案。');
    const size = fitSize(image.width, image.height, maxSide), canvas = makeCanvas(size.width, size.height), ctx = canvas.getContext('2d');
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, size.width, size.height); }
    if (size.resized) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; }
    ctx.drawImage(image, 0, 0, size.width, size.height);
    return { canvas, ...size };
  } finally { image.close(); }
}
export async function encodeStill(file, { type, target, quality = .8, maxQuality = .98, maxSide = 0 }, signal) {
  // JPG has no transparency; without a fill, transparent pixels would turn black.
  const { canvas, width, height, resized } = await drawStill(file, { background: type === 'jpg' ? '#fff' : null, maxSide }, signal);
  const mime = `image/${type === 'jpg' ? 'jpeg' : type}`;
  try {
    const encode = async quality => {
      signal.throwIfAborted();
      const blob = await canvasBlob(canvas, mime, quality);
      if (!blob || blob.type !== mime) throw new Error('此瀏覽器無法輸出這個格式，請改用最新版 Chrome 或 Edge。');
      return { blob, size: blob.size };
    };
    const result = target === null ? await encode(quality) : await searchQuality(encode, target, .01, resized ? Math.min(maxQuality, RESIZED_MAX_QUALITY) : maxQuality);
    signal.throwIfAborted();
    return { ...result, ...(resized ? { resized, width, height } : {}) };
  } finally { canvas.width = canvas.height = 1; }
}
