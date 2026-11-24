import { chromium } from 'playwright';
import { writeFile, mkdir } from 'node:fs/promises';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
page.on('console', m => console.log('BROWSER', m.text()));
page.on('requestfailed', r => console.log('FAILED', r.url(), r.failure()?.errorText));
page.on('response', r => { if(r.status() >= 400) console.log('HTTP', r.status(), r.url()); });
page.on('pageerror', e => console.log('PAGE ERROR', e.message));
await page.goto('http://127.0.0.1:5174');
await page.waitForSelector('.lucide');
await mkdir('.playwright', { recursive: true });
await page.screenshot({ path: '.playwright/desktop.png', fullPage: true });
const results = await page.evaluate(async () => {
  const { processMedia } = await import('/src/engine.js');
  const { FFmpeg } = await import('/node_modules/@ffmpeg/ffmpeg/dist/esm/index.js');
  const c = document.createElement('canvas'); c.width = 320; c.height = 240;
  const ctx = c.getContext('2d'); const pixels = ctx.createImageData(320, 240);
  for (let i = 0; i < pixels.data.length; i += 4) { pixels.data[i] = (i * 17) % 255; pixels.data[i + 1] = Math.random() * 255; pixels.data[i + 2] = i % 255; pixels.data[i + 3] = 255; }
  ctx.putImageData(pixels, 0, 0);
  const make = async type => new File([await new Promise(r => c.toBlob(r, 'image/' + type, .98))], 'noise.' + (type === 'jpeg' ? 'jpg' : type));
  const report = text => console.log(text);
  const signal = new AbortController().signal;
  const results = [];
  for (const type of ['jpeg','png','webp']) {
    try { const file = await make(type); const r = await processMedia(file, 'original', 15000, signal, report); const decoded = await createImageBitmap(r.blob); results.push({ type, input: file.size, output: r.size, met: r.met, dimensions: [decoded.width,decoded.height] }); decoded.close(); }
    catch(e) { results.push({ type, error:e.message }); }
  }
  const f = new FFmpeg();
  const resp = await fetch('/engine/ffmpeg-core.wasm.bin');
  const wasm = URL.createObjectURL(await new Response(resp.body.pipeThrough(new DecompressionStream('gzip'))).blob());
  await f.load({ coreURL: location.origin + '/engine/ffmpeg-core.js', wasmURL: wasm });
  URL.revokeObjectURL(wasm);
  for (const format of ['mp4','gif','webp','mov']) {
    const opts = format === 'webp' ? ['-c:v','libwebp_anim'] : format === 'mp4' || format === 'mov' ? ['-c:v','libx264','-pix_fmt','yuv420p'] : [];
    const code = await f.exec(['-f','lavfi','-i','testsrc=size=160x120:rate=12:duration=1','-y',...opts,'fixture.'+format]);
    if (code !== 0) { results.push({format,fixtureError:true}); continue; }
    const bytes = await f.readFile('fixture.'+format);
    const file = new File([bytes], 'fixture.'+format);
    const outputs = format === 'mp4' ? ['original','webp','gif'] : format === 'mov' ? ['webp','gif'] : ['original'];
    for (const output of outputs) {
      try { const r = await processMedia(file, output, 1000, signal, report); let animation;
        if (['image/webp','image/gif'].includes(r.blob.type)) {
          const d = new ImageDecoder({ data: await r.blob.arrayBuffer(), type:r.blob.type }); await d.tracks.ready;
          const count = d.tracks.selectedTrack.frameCount; let micros = 0; let width,height;
          for(let i=0;i<count;i++){ const { image }=await d.decode({frameIndex:i}); micros+=image.duration||0; width=image.displayWidth; height=image.displayHeight; image.close(); }
          animation={frames:count,duration:micros/1000000,width,height};d.close();
          // An optimized WebP may store identical adjacent pictures as one longer frame.
          // This does not remove a distinct source picture or change presentation timing.
          if(count<1||count>12||width!==160||height!==120||Math.abs(micros/1000000-1)>.1)throw new Error('動畫尺寸、影格數或時長改變：'+JSON.stringify(animation));
        }
        results.push({ type: format, to:output, input:file.size, output:r.size, met:r.met, mime:r.blob.type,animation }); }
      catch(e) { results.push({type:format,to:output,error:e.message}); }
    }
  }
  f.terminate();
  // Exercise actual UI success, unsafe file-name rendering, and byte-cap failure.
  const jpeg = await make('jpeg');
  const transfer = new DataTransfer(); transfer.items.add(new File([jpeg], '<img onerror=alert(1)>.jpg', {type:'image/jpeg'}));
  const input = document.querySelector('#file-input'); input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles:true }));
  return results;
});
console.log(JSON.stringify(results, null, 2));
await writeFile('.playwright/results.json', JSON.stringify(results, null, 2));
await page.locator('#target').fill('15');
await page.locator('#start').click();
await page.waitForFunction(() => document.querySelector('#message').textContent.includes('處理完成'), {timeout:60000});
console.log('UI result:', await page.locator('.file-status').textContent());
await page.screenshot({path:'.playwright/result.png',fullPage:true});
await page.setViewportSize({ width:390,height:844 });
await page.screenshot({path:'.playwright/mobile.png',fullPage:true});
console.log('Mobile overflow:',await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth));
await browser.close();
if (results.some(r=>r.error||r.fixtureError)) process.exitCode=1;
