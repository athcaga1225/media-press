import { searchQuality, boundedCandidateCache } from './search.js';
function check(signal) { if (signal.aborted) throw new DOMException('處理已停止', 'AbortError'); }
let library;
async function optimize(blob, colors, lossy, signal) {
  check(signal);
  library ||= import('gifsicle-wasm-browser');
  const gifsicle = (await library).default;
  const bytes = await blob.arrayBuffer(); check(signal);
  return new Promise((resolve, reject) => {
    // Pinned library exposes its self-contained worker. Owning the Worker lets
    // cancellation terminate real WASM work instead of just hiding the result.
    const worker = new Worker(gifsicle.tool.worker());
    const done = (error, result) => { worker.terminate(); signal.removeEventListener('abort', abort); error ? reject(error) : resolve(result); };
    const abort = () => done(new DOMException('處理已停止', 'AbortError'));
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = () => done(new Error('GIF 最佳化失敗，請改用較小的檔案再試。'));
    worker.onmessage = ({ data }) => {
      if (!Array.isArray(data) || !data[0]?.file?.length) return done(new Error('GIF 最佳化失敗，請確認檔案完整。'));
      const output = new Blob([data[0].file], { type: 'image/gif' });
      done(null, { blob: output, size: output.size, colors, lossy });
    };
    const colorOption = colors < 256 ? `--colors ${colors} ` : '';
    worker.postMessage({ data: [{ name: 'input.gif', file: bytes }], command: [`-O${blob.size > 10000000 ? 1 : 3} --careful --no-comments --no-names ${colorOption}--lossy=${lossy} input.gif -o /out/output.gif`], folder: [], isStrict: false }, [bytes]);
    if (signal.aborted) abort();
  });
}
// Walk GIF blocks, rather than byte-searching compressed pixel data for markers.
export function gifTimeline(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 13 || !['GIF87a', 'GIF89a'].includes(new TextDecoder().decode(bytes.slice(0, 6)))) throw new Error('GIF 檔案不完整。');
  const width = view.getUint16(6, true), height = view.getUint16(8, true);
  if (!width || !height) throw new Error('GIF 尺寸不正確。');
  let at = 13 + (bytes[10] & 128 ? 3 * (2 << (bytes[10] & 7)) : 0), delay = 0, duration = 0;
  const frames = [];
  const skipBlocks = () => { while (at < bytes.length) { const size = bytes[at++]; if (!size) return; at += size; } throw new Error('GIF 資料區塊不完整。'); };
  while (at < bytes.length) {
    const block = bytes[at++];
    if (block === 0x3b) { if (!frames.length) throw new Error('GIF 沒有影格。'); return { width, height, frames, duration }; }
    if (block === 0x21) {
      const label = bytes[at++];
      if (label === 0xf9) {
        if (bytes[at] !== 4 || at + 6 > bytes.length) throw new Error('GIF 影格時間不完整。');
        delay = view.getUint16(at + 2, true) * 10; at += 6;
      } else skipBlocks();
    } else if (block === 0x2c) {
      if (at + 9 > bytes.length) throw new Error('GIF 影格資料不完整。');
      const packed = bytes[at + 8]; at += 9;
      if (packed & 128) at += 3 * (2 << (packed & 7));
      at++; skipBlocks();
      frames.push({ start: duration, duration: delay }); duration += delay; delay = 0;
    } else throw new Error('GIF 資料格式不正確。');
  }
  throw new Error('GIF 檔案結尾不完整。');
}
async function sampler(blob, signal, { decode = true } = {}) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const timing = gifTimeline(bytes);
  if (!decode || !('ImageDecoder' in globalThis) || !await ImageDecoder.isTypeSupported('image/gif')) return { timing, pixels: null };
  const decoder = new ImageDecoder({ data: bytes, type: 'image/gif' });
  const pixels = [];
  try {
    await decoder.tracks.ready;
    const scale = Math.min(1, 192 / timing.width, 192 / timing.height);
    const width = Math.max(1, Math.round(timing.width * scale)), height = Math.max(1, Math.round(timing.height * scale));
    const canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d', { willReadFrequently: true });
    for (const fraction of [0, .5, .9]) {
      check(signal);
      const time = timing.duration * fraction;
      let index = 0;
      for (let i = 1; i < timing.frames.length; i++) if (timing.frames[i].start <= time) index = i;
      const { image } = await decoder.decode({ frameIndex: index });
      try { ctx.clearRect(0, 0, width, height); ctx.drawImage(image, 0, 0, width, height); pixels.push(ctx.getImageData(0, 0, width, height).data); }
      finally { image.close(); }
    }
  } finally { decoder.close(); }
  return { timing, pixels };
}
function pixelError(reference, candidate) {
  let sum = 0, count = 0;
  for (let i = 0; i < reference.length; i++) {
    const a = reference[i], b = candidate[i];
    if (a.length !== b.length) return Infinity;
    for (let j = 0; j < a.length; j += 4) {
      const aa = a[j + 3] / 255, ba = b[j + 3] / 255;
      for (let c = 0; c < 3; c++) sum += (a[j + c] * aa - b[j + c] * ba) ** 2;
      sum += (a[j + 3] - b[j + 3]) ** 2; count += 4;
    }
  }
  return sum / Math.max(1, count);
}
export async function optimizeGifCandidates(bases, target, signal, report, { original = false } = {}) {
  let reference, smallest, best = null, attempt = 0;
  async function consider(result, exact = false, knownSample = null) {
    check(signal);
    // Oversized candidates cannot win the pixel-quality comparison. Still
    // parse their timeline before retaining them as a possible unmet result.
    const sample = knownSample || await sampler(result.blob, signal, {decode:result.size<=target});
    if (sample.timing.width !== reference.timing.width || sample.timing.height !== reference.timing.height || sample.timing.duration !== reference.timing.duration) throw new Error('無法在保留尺寸與播放時間的情況下完成 GIF 壓縮，已停止輸出。請改用其他檔案或格式。');
    if (result.size < smallest.size) smallest = result;
    if (result.size > target) return;
    const error = reference.pixels && sample.pixels ? pixelError(reference.pixels, sample.pixels) : result.lossy + (256 - result.colors) / 2;
    if (!best || error < best.error || (error === best.error && result.size < best.size)) best = { ...result, error, lossless: original && exact };
  }
  // First optimize without color changes. Never requantize an uploaded GIF if
  // structural optimization alone reaches its cap.
  let i = -1;
  for await (const base of bases) {
    i++;
    check(signal);
    if(i===0){reference=await sampler(base,signal);smallest={blob:base,size:base.size,colors:256,lossy:0};}
    await consider({ blob: base, size: base.size, colors: 256, lossy: 0 }, original && i === 0, i===0 ? reference : null);
    const encode = (colors, lossy) => {
      report(`正在壓縮 GIF：第 ${++attempt} 組設定（${colors} 色）…`);
      return optimize(base, colors, lossy, signal);
    };
    const lossless = await encode(256, 0); await consider(lossless, i === 0);
    // Each search has its own bounded cache. Their only shared encoding is
    // the lossless endpoint (256 colors, 0 lossiness), reused explicitly.
    const byLossiness = boundedCandidateCache(q => q === 200 ? lossless : encode(256, 200 - q), target);
    const byPalette = boundedCandidateCache(q => q === 256 ? lossless : encode(q, 0), target);
    if (i === 0 && best?.error === 0) return { ...best, met: true };
    // Keep all colors where possible; search lossiness instead of immediately
    // throwing away gradients. Always start again from the same source GIF.
    const lossy = await searchQuality(q => byLossiness(Math.round(q)), target, 0, 200, 8);
    await consider(lossy);
    // Color reduction can beat severe lossy distortion. Compare actual decoded
    // sample pixels instead of assuming that more palette entries looks better.
    const palette = await searchQuality(q => byPalette(Math.round(q)), target, 2, 256, 8);
    await consider(palette);
  }
  if(!smallest)throw new Error('GIF 沒有可用的色彩方案。');
  return best ? { ...best, met: true } : { ...smallest, met: false };
}
