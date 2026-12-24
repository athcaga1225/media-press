import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const port = 4173;
const url = `http://127.0.0.1:${port}/media-press/`;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--base', '/media-press/'], { stdio: ['ignore','pipe','pipe'] });
let serverLog = '';
server.stdout.on('data', chunk => { serverLog += chunk; });
server.stderr.on('data', chunk => { serverLog += chunk; });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function ready() {
  for (let n = 0; n < 60; n++) {
    if (server.exitCode !== null) throw Error('Preview exited: ' + serverLog.slice(-2000));
    try { const response = await fetch(url); if (response.ok) return; } catch {}
    await delay(500);
  }
  throw Error('Preview not ready: ' + serverLog.slice(-2000));
}
async function bounds(page, selector) {
  const rect = await page.locator(selector).boundingBox();
  assert.ok(rect, selector + ' is not visible');
  return rect;
}
const modes = [
  ['compress', '#start'],
  ['convert', '#start'],
  ['svg', '#start'],
  ['psd', '#psd-start']
];
let browser;
try {
  await ready();
  const indexResponse = await fetch(url);
  const documentHTML = await indexResponse.text();
  const scriptPath = documentHTML.match(/<script[^>]+src="([^"]+)"/)?.[1];
  if (!scriptPath) throw Error('Built index has no entry module');
  const moduleResponse = await fetch(new URL(scriptPath, url));
  const moduleType = moduleResponse.headers.get('content-type') || '';
  const moduleText = await moduleResponse.text();
  process.stdout.write('Preview entry: ' + JSON.stringify({ scriptPath, status: moduleResponse.status, type: moduleType, bytes: moduleText.length }) + '\\n');
  if (!moduleResponse.ok || !moduleType.includes('javascript')) throw Error('Preview JS asset not served as JavaScript');
  browser = await chromium.launch({ headless: true });
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 320, height: 700 }]) {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(6000);
    const runtimeErrors = [];
    const failedRequests = [];
    page.on('pageerror', error => runtimeErrors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') runtimeErrors.push('console: ' + message.text()); });
    page.on('requestfailed', request => failedRequests.push(request.url() + ': ' + request.failure()?.errorText));
    await page.goto(url, { waitUntil: 'load' });
    await page.locator('#compress-tab').waitFor();
    // Initial HTML renders before Vite's module and event handlers are ready.
    await page.waitForFunction(() => Boolean(document.querySelector('#dropzone .upload-icon svg')), null, { timeout: 5000 }).catch(async () => {
      const scripts = await page.locator('script[src]').evaluateAll(nodes => nodes.map(n => n.src));
      throw Error('Client did not start: ' + JSON.stringify({ scripts, runtimeErrors, failedRequests }));
    });
    assert.equal(await page.locator('.intro-aside').isVisible(), false, 'Outdated introduction must stay hidden');
    const hero = await page.locator('.intro h1').evaluate(el => {
      const range = document.createRange(); range.selectNodeContents(el);
      const rects = [...range.getClientRects()].filter(r => r.width > 0);
      return { lineBreak: getComputedStyle(el.querySelector('br')).display, spread: Math.max(...rects.map(r=>r.top))-Math.min(...rects.map(r=>r.top)), width: el.clientWidth, scrollWidth: el.scrollWidth };
    });
    assert.equal(hero.lineBreak, 'none');
    assert.ok(hero.spread < 3 && hero.scrollWidth <= hero.width + 2, 'Hero must fit on one line: '+JSON.stringify(hero));
    // Switching compression size method must not fade the settings region.
    await page.locator('[data-mode="compress"]').click();
    for(const method of ['auto','target']){
      const radio=page.locator('[name="compression-method"][value="'+method+'"]');
      await radio.locator('xpath=following-sibling::span').click();
      assert.equal(await radio.isChecked(),true);
      assert.equal(await page.locator('.work-sidebar:not(.psd-sidebar) .settings-controls').evaluate(el=>el.classList.contains('setting-state-in')),false,'Compression method switch must not trigger panel fade');
      assert.equal(await page.locator('#quality-settings').isVisible(),method==='auto');
      assert.equal(await page.locator('#compression-target').isVisible(),method==='target');
    }
    const baseline = [];
    for (const [mode, selector] of modes) {
      process.stdout.write('Checking ' + JSON.stringify({ viewport, mode }) + '\\n');
      await page.locator(`[data-mode="${mode}"]`).click();
      assert.equal(await page.locator(`[data-mode="${mode}"]`).getAttribute('aria-selected'), 'true', `${mode} did not activate at ${viewport.width}x${viewport.height}`);
      const button = await bounds(page, selector);
      const sidebar = await bounds(page, mode === 'psd' ? '.psd-sidebar' : '.work-sidebar:not(.psd-sidebar)');
      assert.ok(button.x >= sidebar.x - 2 && button.x + button.width <= sidebar.x + sidebar.width + 2, `${mode} CTA horizontal overflow at ${viewport.width}x${viewport.height}`);
      assert.ok(button.y + button.height <= sidebar.y + sidebar.height + 2, `${mode} CTA vertical overflow at ${viewport.width}x${viewport.height}`);
      if (viewport.width > 720) baseline.push({ mode, y: button.y });
      const details = page.locator(mode === 'psd' ? '#psd-processing-help-title' : '#processing-help-title');
      assert.ok(await details.isVisible(), mode + ' help trigger hidden');
      await details.click();
      assert.equal(await page.locator(mode === 'psd' ? '.psd-sidebar .settings-details' : '.work-sidebar:not(.psd-sidebar) .settings-details').getAttribute('open'), '');
      await page.locator('[data-mode="compress"]').click();
      if (mode === 'psd') {
        // Re-enter PSD to verify both the mode state and unit controls.
        await page.locator('#psd-tab').click();
        for (const unit of ['cm','px','percent']) {
          await page.locator(`[data-psd-unit="${unit}"] + span`).click();
          assert.equal(await page.locator(`[data-psd-unit="${unit}"]`).isChecked(), true);
          if (viewport.width > 720) {
            const next = await bounds(page, '#psd-start');
            assert.ok(Math.abs(next.y - button.y) < 3, `PSD unit ${unit} moved CTA at ${viewport.width}x${viewport.height}`);
          }
        }
      }
    }
    if (viewport.width > 720) {
      const heights = baseline.map(entry => entry.y);
      assert.ok(Math.max(...heights) - Math.min(...heights) < 3, 'CTA positions differ across modes: ' + JSON.stringify(baseline));
    }
    // Exercise the real large-file notice without allocating a 300 MB fixture.
    await page.locator('#convert-tab').click();
    await page.locator('[data-size="1000"]').click();
    assert.equal(await page.locator('#target').inputValue(),'1');
    assert.equal(await page.locator('#unit').inputValue(),'1000000');
    await page.locator('[data-size="400"]').click();
    assert.equal(await page.locator('#target').inputValue(),'400');
    assert.equal(await page.locator('#unit').inputValue(),'1000');
    assert.equal(await page.locator("#webp-quality-trigger,#webp-quality-panel").count(),0,"manual WebP quality must not appear");
    await page.locator('[name="video-output"][value="gif"] + span').click();
    assert.equal(await page.locator('#output').inputValue(),'gif','video output choice must stick');
    assert.equal(await page.locator('[name="video-output"][value="gif"]').isChecked(),true);
    await page.locator('[name="video-output"][value="webp"] + span').click();
    assert.equal(await page.locator('#output').inputValue(),'webp','video output choice must stick');
    assert.equal(await page.locator('[name="video-output"][value="webp"]').isChecked(),true);
    const dropBefore=await bounds(page,'#dropzone'),ctaBefore=await bounds(page,'#start');
    await page.evaluate(()=>{
      const file=new File([new Uint8Array(16)],'large.mov',{type:'video/quicktime'});
      Object.defineProperty(file,'size',{value:306640000});
      const dt=new DataTransfer();dt.items.add(file);
      document.querySelector('#dropzone').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));
    });
    assert.equal(await page.locator('#file-feedback').isVisible(),false,'supported large video should not show a warning');
    assert.equal(await page.locator('#count').textContent(),'1');
    const dropAfter=await bounds(page,'#dropzone'),heading=await bounds(page,'.workspace>.work-area .queue-heading'),upload=await bounds(page,'#dropzone .upload-icon'),ctaAfter=await bounds(page,'#start');
    assert.ok(Math.abs(dropBefore.height-dropAfter.height)<2,'large video changed upload area height');
    assert.ok(upload.y>=dropAfter.y&&upload.y+upload.height<=dropAfter.y+dropAfter.height,'upload icon escaped dropzone');
    assert.ok(dropAfter.y+dropAfter.height<=heading.y+1,'dropzone overlaps queue heading');
    if(viewport.width>720)assert.ok(Math.abs(ctaAfter.y-ctaBefore.y)<3,'large video moved desktop CTA');
    await page.locator('#clear').click();
    assert.equal(await page.locator('#file-feedback').isVisible(),false);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 2, `Horizontal page overflow ${overflow}px at ${viewport.width}x${viewport.height}`);
    assert.deepEqual(runtimeErrors, [], `Runtime errors at ${viewport.width}x${viewport.height}`);
    await page.close();
  }
  // Image format conversion must produce real files of the chosen type.
  const convertPage=await browser.newPage({viewport:{width:1440,height:900}});
  await convertPage.goto(url,{waitUntil:'load'});
  await convertPage.waitForFunction(()=>Boolean(document.querySelector('#dropzone .upload-icon svg')));
  await convertPage.locator('#file-input').setInputFiles({name:'dot.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')});
  for(const [format,mime] of [['webp','image/webp'],['jpg','image/jpeg']]){
    await convertPage.locator('#image-output').selectOption(format);
    await convertPage.locator('#start').click();
    const link=convertPage.locator('#queue a.download[download="dot.'+format+'"]');
    await link.waitFor({timeout:15000});
    assert.equal(await link.evaluate(async a=>(await(await fetch(a.href)).blob()).type),mime);
  }
  // Downscaling follows the chosen longest side, also when several files run at once.
  const wide=await convertPage.evaluate(async()=>{const c=new OffscreenCanvas(1000,500);c.getContext('2d').fillRect(0,0,1000,500);return [...new Uint8Array(await(await c.convertToBlob({type:'image/png'})).arrayBuffer())]});
  await convertPage.locator('#clear').click();
  await convertPage.locator('#image-size').selectOption('800');
  await convertPage.locator('#file-input').setInputFiles(['a','b','c'].map(n=>({name:n+'.png',mimeType:'image/png',buffer:Buffer.from(wide)})));
  await convertPage.locator('#start').click();
  await convertPage.waitForFunction(()=>document.querySelectorAll('#queue a.download').length===3,null,{timeout:20000});
  assert.deepEqual(await convertPage.evaluate(async()=>{const o=[];for(const a of document.querySelectorAll('#queue a.download')){const m=await createImageBitmap(await(await fetch(a.href)).blob());o.push(a.download+' '+m.width+'x'+m.height)}return o}),['a.jpg 800x400','b.jpg 800x400','c.jpg 800x400']);
  await convertPage.locator('#image-size').selectOption('0');
  // Automatic download is opt-in and produces exactly one download per run.
  await convertPage.locator('#auto-download').check();
  const png={mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')};
  await convertPage.locator('#clear').click();
  await convertPage.locator('#file-input').setInputFiles({name:'one.png',...png});
  let [autoFile]=await Promise.all([convertPage.waitForEvent('download',{timeout:15000}),convertPage.locator('#start').click()]);
  assert.equal(autoFile.suggestedFilename(),"one.jpg");
  await convertPage.locator('#file-input').setInputFiles([{name:'two.png',...png},{name:'three.png',...png}]);
  [autoFile]=await Promise.all([convertPage.waitForEvent('download',{timeout:15000}),convertPage.locator('#start').click()]);
  assert.equal(autoFile.suggestedFilename(),"media-press-results.zip");
  await convertPage.close();
  // Native preview opens the actual output Blob, not the original input.
  const previewPage=await browser.newPage({viewport:{width:1440,height:900}});
  await previewPage.goto(url,{waitUntil:'load'});
  await previewPage.waitForFunction(()=>Boolean(document.querySelector('#dropzone .upload-icon svg')));
  await previewPage.locator('#svg-tab').click();
  await previewPage.locator('#file-input').setInputFiles({name:'preview.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="48"><rect width="32" height="48" fill="red"/></svg>')});
  assert.equal(await previewPage.locator('.result-preview').count(),0);
  await previewPage.locator('#start').click();
  const previewLink=previewPage.locator('.result-preview');
  await previewLink.waitFor();
  const href=await previewLink.getAttribute('href');
  assert.ok(href.startsWith('blob:'));
  assert.equal(href,await previewPage.locator('.file-row .download').getAttribute('href'));
  assert.equal(await previewLink.getAttribute('target'),'_blank');
  await previewLink.hover();
  await previewPage.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.preview-overlay')).opacity)>.9);
  assert.equal(await previewLink.locator('.preview-overlay svg').count(),1);
  const popupPromise=previewPage.waitForEvent('popup');
  await previewLink.click();
  const popup=await popupPromise;
  await popup.waitForLoadState('load');
  assert.equal(popup.url(),href);
  await popup.close();
  await previewPage.locator('#clear').click();
  assert.equal(await previewPage.locator('.result-preview').count(),0);
  await previewPage.close();
  // Real Chromium OPFS with a deliberate write failure on the second queued file.
  const queuePage = await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  queuePage.setDefaultTimeout(15000);
  await queuePage.addInitScript(()=>{
    const original=FileSystemFileHandle.prototype.createWritable;
    let jobs=0;
    window.__quotaFault={enabled:true,failed:0,cleanupFault:false,cleanupFailures:0};
    const removeEntry=FileSystemDirectoryHandle.prototype.removeEntry;
    FileSystemDirectoryHandle.prototype.removeEntry=async function(name,...args){
      if(name.startsWith('direct-locked-')&&window.__quotaFault.cleanupFault){window.__quotaFault.cleanupFailures++;throw new DOMException('Injected cleanup failure','NotAllowedError')}
      return removeEntry.call(this,name,...args);
    };
    FileSystemFileHandle.prototype.createWritable=async function(...args){
      const writer=await original.apply(this,args);
      if(!this.name.startsWith('direct-locked-'))return writer;
      const job=++jobs,write=writer.write.bind(writer);
      let writes=0;
      writer.write=async function(data){
        if(job===2&&++writes===2&&window.__quotaFault.enabled){
          window.__quotaFault.failed++;
          throw new DOMException('Injected browser write failure','QuotaExceededError');
        }
        return write(data);
      };
      return writer;
    };
  });
  const be=(n,bytes=4)=>{const b=Buffer.alloc(bytes);if(bytes===8)b.writeBigUInt64BE(BigInt(n));else b.writeUIntBE(n,0,bytes);return b};
  const cat=(...a)=>Buffer.concat(a),ascii=s=>Buffer.from(s,'ascii');
  const raw=Buffer.from(Array.from({length:64},(_,i)=>i));
  const plane=cat(be(0,2),raw),extra=cat(be(0),be(0),Buffer.from([1,76,0,0]));
  const record=cat(be(0),be(0),be(8),be(8),be(3,2),...Array.from({length:3},(_,i)=>cat(be(i,2),be(plane.length,8))),ascii('8BIMnorm'),Buffer.from([255,0,0,0]),be(extra.length),extra);
  let layers=cat(be(1,2),record,plane,plane,plane);if(layers.length%2)layers=cat(layers,Buffer.alloc(1));
  const resources=cat(ascii('8BIM'),be(1005,2),be(0,2),be(16),be(72*65536),be(1,2),be(1,2),be(72*65536),be(1,2),be(1,2));
  const header=cat(ascii('8BPS'),be(2,2),Buffer.alloc(6),be(3,2),be(8),be(8),be(8,2),be(3,2),be(0),be(resources.length),resources);
  const section=cat(be(layers.length,8),layers,be(13),Buffer.alloc(13));
  const fixture=cat(header,be(section.length,8),section,be(0,2),raw,raw,raw);
  await queuePage.goto(url,{waitUntil:'load'});
  await queuePage.waitForFunction(()=>Boolean(document.querySelector('#dropzone .upload-icon svg')));
  await queuePage.locator('#psd-tab').click();
  await queuePage.locator('#psd-file').setInputFiles(['first','second','third'].map(name=>({name:name+'.psb',mimeType:'application/octet-stream',buffer:fixture})));
  await queuePage.waitForFunction(()=>!document.querySelector('#psd-start').disabled);
  for(const percent of ['75','25','50']){
    await queuePage.locator(`[data-psd-percent="${percent}"]`).click();
    assert.equal(await queuePage.locator('#psd-percent').inputValue(),percent);
    assert.deepEqual(await queuePage.locator('[data-psd-percent].selected').allTextContents(),[percent+'%']);
  }
  await queuePage.locator('#psd-start').click();
  await queuePage.waitForFunction(()=>document.querySelector('#psd-message').textContent.includes('已暫停佇列')&&!document.querySelector('#psd-start').disabled);
  const rows=queuePage.locator('#psd-items .psd-document');
  assert.equal(await rows.count(),3);
  assert.match(await rows.nth(0).locator('[data-part="psd-result-time"]').textContent(),/秒/);
  assert.equal(await rows.nth(0).locator('[data-part="psd-download"]').isVisible(),true);
  assert.match(await rows.nth(1).locator('[data-part="psd-source-info"]').textContent(),/QuotaExceededError/);
  assert.match(await rows.nth(2).locator('[data-part="psd-source-info"]').textContent(),/等待處理/);
  assert.equal(await queuePage.evaluate(()=>window.__quotaFault.failed),1);
  const outputNames=()=>queuePage.evaluate(async()=>{
    const root=await navigator.storage.getDirectory(),dir=await root.getDirectoryHandle('media-press-lab'),names=[];
    for await(const [name] of dir.entries())if(name.startsWith('direct-locked-'))names.push(name);
    return names;
  });
  assert.equal((await outputNames()).length,1,'failed output must be removed');
  // Simulate a failed download at the link boundary without altering Chromium's
  // context-wide download policy. A separate real download verifies retry bytes.
  const originalOutput=await outputNames();
  const originalHref=await rows.nth(0).locator('[data-part="psd-download"]').getAttribute('href');
  await queuePage.evaluate(()=>{
    window.__blockedDownloads=0;
    document.addEventListener('click',event=>{
      if(event.target.closest('[data-part="psd-download"]')){
        event.preventDefault();
        window.__blockedDownloads++;
      }
    },{capture:true,once:true});
  });
  await rows.nth(0).locator('[data-part="psd-download"]').click();
  assert.equal(await queuePage.evaluate(()=>window.__blockedDownloads),1);
  assert.deepEqual(await outputNames(),originalOutput);
  assert.equal(await rows.nth(0).locator('[data-part="psd-download"]').getAttribute('href'),originalHref);
  assert.equal(await rows.nth(0).locator('[data-part="psd-download"]').isVisible(),true);
  const downloaded=queuePage.waitForEvent('download');
  await rows.nth(0).locator('[data-part="psd-download"]').click();
  const download=await downloaded;
  assert.equal(download.suggestedFilename(),'first-small.psb');
  assert.equal(await download.failure(),null);
  const downloadedBytes=await (await import('node:fs/promises')).readFile(await download.path());
  const storedBytes=await queuePage.evaluate(async name=>{const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('media-press-lab');return Array.from(new Uint8Array(await (await (await dir.getFileHandle(name)).getFile()).arrayBuffer()));},originalOutput[0]);
  assert.deepEqual(downloadedBytes,Buffer.from(storedBytes),'retried download must match stored output bytes');
  assert.equal((await outputNames()).length,1,'download must retain output until removal');
  await queuePage.evaluate(()=>{window.__quotaFault.cleanupFault=true});
  await rows.nth(0).locator('[data-part="psd-remove"]').click();
  await queuePage.waitForFunction(()=>document.querySelector('#psd-message').textContent.includes('暫存清理失敗')&&!document.querySelector('#psd-items [data-part="psd-remove"]').disabled);
  assert.equal(await rows.count(),3);
  assert.deepEqual(await outputNames(),originalOutput);
  assert.equal(await rows.nth(0).locator('[data-part="psd-download"]').getAttribute('href'),originalHref);
  assert.equal(await rows.nth(0).locator('[data-part="psd-download"]').isVisible(),true);
  const retained=queuePage.waitForEvent('download');
  await rows.nth(0).locator('[data-part="psd-download"]').click();
  assert.equal(await (await retained).failure(),null);
  await queuePage.evaluate(()=>{window.__quotaFault.cleanupFault=false});
  await rows.nth(0).locator('[data-part="psd-remove"]').click();
  await queuePage.waitForFunction(()=>document.querySelectorAll('#psd-items .psd-document').length===2);
  assert.equal((await outputNames()).length,0);
  await queuePage.evaluate(()=>{window.__quotaFault.enabled=false});
  await queuePage.locator('#psd-start').click();
  await queuePage.waitForFunction(()=>document.querySelectorAll('#psd-items .psd-complete').length===2&&!document.querySelector('#psd-clear').disabled);
  assert.equal((await outputNames()).length,2);
  await queuePage.evaluate(()=>{window.__quotaFault.cleanupFault=true});
  await queuePage.locator('#psd-clear').click();
  await queuePage.waitForFunction(()=>!document.querySelector('#psd-clear').disabled&&document.querySelector('#psd-message').textContent.includes('暫存清理失敗'));
  assert.equal(await rows.count(),2);
  assert.equal((await outputNames()).length,2);
  assert.equal(await rows.nth(0).locator('[data-part="psd-download"]').isVisible(),true);
  await queuePage.evaluate(()=>{window.__quotaFault.cleanupFault=false});
  await queuePage.locator('#psd-clear').click();
  await queuePage.waitForFunction(()=>document.querySelector('#psd-count').textContent==='0');
  assert.equal((await outputNames()).length,0);
  await queuePage.close();
  process.stdout.write('Browser quota injection: queue pause, previous output download, cleanup and resume passed.\\n');
  process.stdout.write('Browser smoke: all four modes, fixed CTA, PSD units, help and viewport checks passed.\\n');
} finally {
  await browser?.close();
  server.kill('SIGTERM');
  server.stdout.destroy();
  server.stderr.destroy();
}
