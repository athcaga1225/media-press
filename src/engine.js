import { FFmpeg } from '@ffmpeg/ffmpeg';
import { searchQuality, formatBytes, boundedCandidateCache, mp4Rates, useFastVideoWebp, searchVideoWebp } from './search.js';
import { optimizeGifCandidates } from './gif-optimizer.js';
import { decodeHeic, isHeicFile } from './heic.js';
import { imageOutput } from './image-output.js';
import { withEngineFile } from './engine-cache.js';
const ANIMATED_PNG = '這是動態 PNG（APNG），壓縮後會變成單張圖片，因此未處理。原檔未變更。';
let ffmpeg, loadPromise;
let logs = [];
let activeProgress = null;
export function stopEngine() {
  if (ffmpeg) { try { ffmpeg.terminate(); } catch {} }
  ffmpeg = null; loadPromise = null; activeProgress = null;
}
async function getEngine(signal, report) {
  if (ffmpeg?.loaded) return ffmpeg;
  if (!loadPromise) loadPromise = (async () => {
    report('首次使用需下載轉檔工具（約 10 MB），請稍候…');
    const f = new FFmpeg(); ffmpeg = f;
    f.on('log', ({ message }) => {
      logs.push(message); if (logs.length > 150) logs.shift();
      const state = activeProgress;
      if (!state || !message.includes('showinfo') || performance.now() - state.last < 400) return;
      const frame = message.match(/n:\s*(\d+).*?pts_time:([\d.e+-]+)/);
      if (!frame) return;
      state.last = performance.now();
      state.report(`${state.label} · 已讀取 ${Number(frame[1]) + 1} 個影格（${Math.max(0, Number(frame[2])).toFixed(1)}${state.duration > 0 ? ` / ${state.duration.toFixed(1)}` : ''} 秒）`);
    });
    // The version in the URL replaces the stored copy whenever the engine package is updated.
    const engineURL = name => new URL(`${import.meta.env.BASE_URL}engine/${name}?v=${__ENGINE_VERSION__}`, location.href).href;
    const wasm = await withEngineFile(engineURL('ffmpeg-core.wasm.bin'), signal, async bytes => {
      const blob = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')), { headers: { 'Content-Type': 'application/wasm' } }).blob();
      const magic = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
      if (String.fromCharCode(...magic) !== '\0asm') throw new Error('轉檔工具檔案不完整，請重新整理頁面後再試。');
      return blob;
    });
    check(signal);
    const wasmURL = URL.createObjectURL(wasm);
    try { await f.load({ coreURL: engineURL('ffmpeg-core.js'), wasmURL }); }
    finally { URL.revokeObjectURL(wasmURL); }
    return f;
  })().catch(e => { stopEngine(); throw e; });
  return loadPromise;
}
async function runEncoding(f, args, report, label, duration) {
  activeProgress = { report, label, duration, last: -Infinity };
  try { return await f.exec(args); } finally { activeProgress = null; }
}
function check(signal) { if (signal.aborted) throw new DOMException('處理已停止', 'AbortError'); }
async function isAnimated(file) {
  if (/\.gif$/i.test(file.name)) return true;
  if (!/\.webp$/i.test(file.name)) return false;
  const bytes = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  // Extended WebP VP8X animation flag. Unlike a text search this cannot match image payload.
  return bytes.length >= 21 && String.fromCharCode(...bytes.slice(12, 16)) === 'VP8X' && Boolean(bytes[20] & 2);
}
// APNG declares its animation (acTL) before the first image data chunk.
export async function isAnimatedPng(file) {
  for (let offset = 8; offset + 8 <= file.size;) {
    const view = new DataView(await file.slice(offset, offset + 8).arrayBuffer());
    const type = String.fromCharCode(...new Uint8Array(view.buffer, 4, 4));
    if (type === 'acTL') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    offset += 12 + view.getUint32(0);
  }
  return false;
}
async function drawImageFile(file, signal, background) {
  const image = await (isHeicFile(file.name) ? decodeHeic(file, signal) : createImageBitmap(file));
  if (signal.aborted) { image.close(); check(signal); }
  if (image.width * image.height > 40000000) { image.close(); throw new Error('圖片超過 4,000 萬像素，請改用較小的檔案。'); }
  const canvas = document.createElement('canvas');
  canvas.width = image.width; canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(image, 0, 0); image.close();
  return canvas;
}
// Decode in the browser first so orientation and color profiles are applied before PNG optimization.
async function toPngFile(file, signal, report) {
  report('正在轉換為 PNG…');
  const canvas = await drawImageFile(file, signal);
  try {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    check(signal);
    if (!blob) throw new Error('瀏覽器可用記憶體不足，無法轉成 PNG。請改用較小的檔案。');
    return new File([blob], 'converted.png', { type: 'image/png' });
  } finally { canvas.width = canvas.height = 1; }
}
async function canvasCompress(file, type, target, signal, report, quality = .8, maxQuality = .98) {
  // JPG has no transparency; without a fill, transparent pixels would turn black.
  const canvas = await drawImageFile(file, signal, type === 'jpg' ? '#fff' : null);
  try {
    const encode = async (quality, attempt) => {
      check(signal); report(`正在嘗試第 ${attempt} 組壓縮設定，尺寸 ${canvas.width} × ${canvas.height} px…`);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, `image/${type === 'jpg' ? 'jpeg' : type}`, quality));
      if (!blob || blob.type !== `image/${type === 'jpg' ? 'jpeg' : type}`) throw new Error('此瀏覽器無法輸出這個格式，請改用最新版 Chrome 或 Edge。');
      return { blob, size: blob.size };
    };
    const result = target === null ? await encode(quality, 1) : await searchQuality(encode, target, .01, maxQuality);
    check(signal); return result;
  } finally { canvas.width = canvas.height = 1; }
}
async function decodeAnimatedWebp(file, f, signal, report, cleanup) {
  if (!('ImageDecoder' in window) || !await ImageDecoder.isTypeSupported('image/webp')) throw new Error('此瀏覽器無法讀取 WebP 動畫。請改用最新版 Chrome 或 Edge，或選擇 GIF／MP4 檔案。');
  const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: 'image/webp' });
  let canvas, ctx;
  try {
    await decoder.tracks.ready;
    const count = decoder.tracks.selectedTrack.frameCount;
    let manifest = '', lastName;
    for (let i = 0; i < count; i++) {
      check(signal); report(`正在讀取 WebP 動畫：${i + 1} / ${count} 個影格…`);
      const { image } = await decoder.decode({ frameIndex: i });
      try {
        if(!canvas || canvas.width!==image.displayWidth || canvas.height!==image.displayHeight){
          canvas=new OffscreenCanvas(image.displayWidth,image.displayHeight);ctx=canvas.getContext('2d');
        }
        ctx.clearRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(image,0,0);
        const blob = await canvas.convertToBlob({ type: 'image/png' });
        const name = `frame-${i}.png`;
        cleanup.push(name); await f.writeFile(name, new Uint8Array(await blob.arrayBuffer()));
        manifest += `file '${name}'\noption framerate 1000\nduration ${(image.duration || 100000) / 1000000}\n`; lastName = name;
      } finally { image.close(); }
    }
    // concat repeats the last file to honor its duration; frame count is explicitly limited below.
    manifest += `file '${lastName}'\noption framerate 1000\n`; 
    cleanup.push('frames.txt'); await f.writeFile('frames.txt', new TextEncoder().encode(manifest));
    return { args: ['-f', 'concat', '-safe', '0', '-i', 'frames.txt'], count };
  } finally { decoder.close(); }
}
export async function processMedia(file, output, target, signal, report, { level = 'balanced', webpStrategy = 'auto' } = {}) {
  const extension = file.name.split('.').pop().toLowerCase();
  const chosen = imageOutput(file.name, output);
  if (['jpg', 'png', 'webp'].includes(chosen) && imageOutput(file.name, 'jpg') === 'jpg') {
    if (extension === 'png' && await isAnimatedPng(file)) throw new Error(ANIMATED_PNG);
    if (extension === 'webp' && await isAnimated(file)) output = 'original';
    else if (chosen === 'png' && extension !== 'png') {
      const { unchanged, ...result } = await processMedia(await toPngFile(file, signal, report), 'original', target, signal, report, { level });
      return { ...result, convertedTo: 'png', ...(unchanged ? { lossless: true } : {}) };
    } else output = chosen === (extension === 'jpeg' ? 'jpg' : extension) ? 'original' : chosen;
  }
  const format = output === 'original' ? (extension === 'jpeg' || isHeicFile(file.name) ? 'jpg' : extension) : output;
  const heic = isHeicFile(file.name), sameFormat = output === 'original' && !heic, convertedTo = !sameFormat && !['mp4', 'mov'].includes(extension) ? format : null;
  const automatic = target === null;
  const quality = { high: .9, balanced: .8, small: .65 }[level] ?? .8;
  if (automatic && (['mp4', 'mov'].includes(extension) || !['jpg', 'png', 'webp', 'gif'].includes(format))) throw new Error('不指定大小模式僅支援 JPG、PNG、WebP、GIF 圖片。影片請使用指定大小模式。');
  const finish = result => {
    if (sameFormat && file.size <= result.size) result = { blob: file, size: file.size, met: automatic || file.size <= target, unchanged: true };
    return { ...result, format, ...(convertedTo ? { convertedTo } : {}), ...(automatic ? { unbounded: true, met: true } : {}) };
  };
  check(signal);
  if (!automatic && sameFormat && file.size <= target) return { blob: file, size: file.size, met: true, format, unchanged: true };
  if (extension === 'png' && await isAnimatedPng(file)) throw new Error(ANIMATED_PNG);
  const animated = await isAnimated(file);
  if (['jpg', 'webp'].includes(format) && !animated && !['mp4', 'mov'].includes(extension)) {
    // A format change should not inflate a small source just to fill the allowed size.
    return finish(await canvasCompress(file, format, target, signal, report, quality, convertedTo ? .92 : .98));
  }
  if (extension === 'gif' && format === 'gif') {
    const result = await optimizeGifCandidates([file], automatic ? Infinity : target, signal, report, { original: true });
    return finish({ ...result, unchanged: result.blob === file });
  }
  const f = await getEngine(signal, report); check(signal);
  const inputName = `/source/input.${extension}`, outputName = `output.${format}`;
  const cleanup = [outputName]; let mounted = false, inputDirectory = false;
  try {
    report(`正在準備讀取檔案（${formatBytes(file.size)}），請稍候…`);
    await f.createDir('/source'); inputDirectory = true;
    // Read file ranges through WORKERFS instead of copying the full input into MEMFS.
    await f.mount('WORKERFS', { blobs: [{ name: `input.${extension}`, data: file }] }, '/source');
    mounted = true; check(signal);
    let input = ['-i', inputName], frameCount;
    if (extension === 'webp' && animated) {
      const decoded = await decodeAnimatedWebp(file, f, signal, report, cleanup);
      input = decoded.args; frameCount = decoded.count;
    }
    logs = [];
    if (format === 'mp4' || format === 'webp' || format === 'gif') {
      // This intentionally fails without output; FFmpeg still prints source stream metadata.
      await f.exec(['-hide_banner', '-i', inputName]);
    }
    const metadata = logs.join('\n');
    const durationMatch = metadata.match(/Duration:\s*(\d+):(\d+):([\d.]+)/);
    const duration = durationMatch ? Number(durationMatch[1]) * 3600 + Number(durationMatch[2]) * 60 + Number(durationMatch[3]) : 0;
    if (format === 'mp4' && !duration) throw new Error('無法讀取影片長度，請確認 MP4 檔案完整。');
    const hasAudio = /Stream .*Audio:/.test(metadata);
    const frameLimit = frameCount ? ['-frames:v', String(frameCount)] : [];
    if (format === 'gif') {
      // Generate each color variant only when the optimizer needs it.
      async function* bases() {
      // Each palette/dither variant comes from the original video. Stable
      // ordered dithering is often substantially easier for GIF to compress.
      for (const [index, dither] of ['sierra2_4a', 'bayer:bayer_scale=3', 'none'].entries()) {
        check(signal); report(`正在準備 GIF 色彩，保留原始尺寸與播放時間…`);
        const filter = `[0:v]showinfo,split[a][b];[a]palettegen=max_colors=256:reserve_transparent=1[p];[b][p]paletteuse=dither=${dither}:diff_mode=rectangle[v]`;
        const code = await runEncoding(f, ['-hide_banner', '-y', ...input, '-filter_complex', filter,
          '-map', '[v]', ...frameLimit, '-fps_mode', 'passthrough', '-loop', '0', outputName], report, `正在產生 GIF（${index + 1} / 3）`, duration);
        check(signal);
        if (code !== 0) throw new Error('GIF 編碼失敗，請確認檔案完整或改用較小檔案。');
        const bytes = await f.readFile(outputName); await f.deleteFile(outputName);
        yield new Blob([bytes], { type: 'image/gif' });
      }
      }
      return { ...await optimizeGifCandidates(bases(), target, signal, report), format };
    }
    const encode = async (quality, attempt, effort = 6) => {
      check(signal); report(`正在嘗試第 ${attempt} 組壓縮設定，保留原始尺寸與影格率…`);check(signal);
      let options;
      if (format === 'png') {
        if (quality < 0) options = ['-map', '0:v:0', '-frames:v', '1', '-c:v', 'png', '-compression_level', '9', '-pred', 'mixed'];
        else {
        const colors = Math.max(4, Math.min(256, Math.round(quality)));
        const filter = `[0:v]split[a][b];[a]palettegen=max_colors=${colors}:reserve_transparent=1[p];[b][p]paletteuse=dither=sierra2_4a[v]`;
        options = ['-filter_complex', filter, '-map', '[v]', ...frameLimit, '-fps_mode', 'passthrough', '-frames:v', '1', '-compression_level', '9'];
        }
      } else if (format === 'webp') {
        // Encode the animation as a whole: libwebp can reuse unchanged areas,
        // select keyframes and blend delta rectangles instead of paying for a
        // full canvas per frame. No scaling, FPS filter or intermediate lossy file.
        options = ['-map', '0:v:0', '-an', '-c:v', 'libwebp_anim',
          '-vf', 'showinfo',
          '-lossless', quality < 0 ? '1' : '0',
          '-quality', String(quality < 0 ? (effort === 6 ? 100 : 25) : Math.round(quality)),
          '-compression_level', String(effort), '-loop', '0', ...frameLimit,
          '-fps_mode', 'passthrough'];
      } else if (format === 'mp4') {
        const {videoRate,audioRate} = mp4Rates(target,duration,quality,hasAudio);
        const dimensions = metadata.match(/Video:.*?\b(\d{2,5})x(\d{2,5})\b/);
        const odd = dimensions && (Number(dimensions[1]) % 2 || Number(dimensions[2]) % 2);
        options = ['-map', '0:v:0', '-map', '0:a:0?', '-vf', 'showinfo', '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', String(videoRate), '-maxrate', String(videoRate), '-bufsize', String(videoRate * 2), '-pix_fmt', odd ? 'yuv444p' : 'yuv420p', '-fps_mode', 'passthrough', '-c:a', 'aac', '-b:a', String(audioRate || 8000), '-movflags', '+faststart'];
      } else throw new Error('不支援此輸出格式。');
      logs = [];
      const code = await runEncoding(f, ['-hide_banner', '-y', ...input, ...options, outputName], report, `第 ${attempt} 組壓縮設定`, duration);
      check(signal);
      if (code !== 0) throw new Error('無法完成轉檔。檔案可能損壞、使用不支援的格式，或超出裝置可用記憶體。請改用較小的檔案或最新版 Chrome。');
      const bytes = await f.readFile(outputName);
      const mime = { png: 'image/png', gif: 'image/gif', webp: 'image/webp', mp4: 'video/mp4' }[format];
      const blob = new Blob([bytes], { type: mime });
      await f.deleteFile(outputName);
      return { blob, size: blob.size };
    };
    const range = format === 'png' ? [4, 256, 6] : format === 'mp4' ? [.03, .94, 5] : [0, 100, 9];
    let result;
    if (automatic) {
      report(format === 'png' ? '正在最佳化 PNG，保留原始像素與透明度…' : '正在壓縮圖片，保留原始尺寸與動畫時間…');
      result = await encode(format === 'png' ? -1 : quality * 100, 1);
      if (format === 'png') result.lossless = true;
    } else if (format === 'webp' && ['mp4','mov'].includes(extension) && (webpStrategy==='fast' || (webpStrategy!=='legacy' && useFastVideoWebp(extension,target)))) {
      result = await searchVideoWebp(encode,target,webpStrategy==='fast'?{}:webpStrategy==='economy'?{fineEffort:4,quickIterations:4,earlyFill:.94,maxFineAttempts:3}:{fineEffort:4,quickIterations:5});
    } else if (format === 'webp') {
      // Graphics can be smaller in true lossless mode than in high-quality lossy
      // mode. Never force them through lossy encoding if lossless already fits.
      report('正在嘗試無損 WebP 編碼，保留原始尺寸與播放時間…');
      const lossless = await encode(-1, 1);
      if (lossless.size <= target) result = { ...lossless, met: true, lossless: true };
      else {
        const cached = boundedCandidateCache(encode, target);
        result = await searchQuality((quality, attempt) => cached(Math.round(quality), attempt + 1), target, ...range);
        if (!result.met && lossless.size < result.size) result = { ...lossless, met: false, lossless: true };
      }
    } else if (format === 'mp4') {
      // Different quality fractions can clamp to exactly the same bitrate pair.
      // Reuse only identical encoder settings, never approximate the target.
      const cached = boundedCandidateCache((key,q,attempt)=>encode(q,attempt),target,key=>{
        const [v,a]=key.split('/').map(Number);return v+a;
      });
      result = await searchQuality((q,attempt)=>{
        const {videoRate,audioRate}=mp4Rates(target,duration,q,hasAudio);
        return cached(videoRate+'/'+audioRate,q,attempt);
      },target,...range);
    } else result = await searchQuality(encode, target, ...range);
    // Preserve an already smaller original instead of presenting a larger recompression as success.
    return finish(result);
  } catch (error) {
    if (!signal.aborted && /memory|out of bounds|allocation|RuntimeError|Aborted/i.test(String(error?.message || error))) {
      stopEngine();
      throw new Error('瀏覽器可用記憶體不足，這個檔案尚未完成處理。請關閉其他分頁，或改用較短、較低解析度的影片再試。');
    }
    throw error;
  } finally {
    activeProgress = null;
    for (const name of cleanup) { try { if (f.loaded) await f.deleteFile(name); } catch {} }
    try { if (mounted && f.loaded) await f.unmount('/source'); } catch {}
    try { if (inputDirectory && f.loaded) await f.deleteDir('/source'); } catch {}
  }
}
