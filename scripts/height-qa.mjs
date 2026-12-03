import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1340,height:894},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.SITE_URL||'http://127.0.0.1:5174');await page.evaluate(()=>document.fonts.ready);
 const bounds=()=>page.evaluate(()=>{const w=document.querySelector('.workspace');return {height:w.getBoundingClientRect().height,document:document.documentElement.scrollHeight,overflow:w.scrollHeight>w.clientHeight+1};});
 const baseline=await bounds();assert.ok(baseline.document<=894,'desktop page must fit viewport');
 await page.locator('[data-size="150"]').click();assert.equal(await page.locator('#target').inputValue(),'150');assert.equal(await page.locator('#unit').inputValue(),'1000');assert.equal(await page.locator('[data-size="150"]').getAttribute('aria-pressed'),'true');
 const fixture=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#315fe9"/></svg>');
 await page.locator('#svg-tab').click();assert.deepEqual(await bounds(),baseline);
 const seven=Array.from({length:7},(_,i)=>({name:`測試圖片-${i}.svg`,mimeType:'image/svg+xml',buffer:fixture}));
 await page.locator('#file-input').setInputFiles(seven);assert.deepEqual(await bounds(),baseline);
 await page.locator('.workspace').screenshot({path:'.playwright/fixed-height-seven.png',animations:'disabled'});
 const more=Array.from({length:23},(_,i)=>({name:`附加圖片-${i}.svg`,mimeType:'image/svg+xml',buffer:fixture}));await page.locator('#file-input').setInputFiles(more);assert.deepEqual(await bounds(),baseline);
 assert.equal(await page.locator('#queue').evaluate(n=>n.scrollHeight>n.clientHeight),true);
 await page.locator('#start').click();await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('處理完成：30 / 30'));
 assert.deepEqual(await bounds(),baseline);
 await page.locator('.file-details details').first().locator('summary').click();assert.deepEqual(await bounds(),baseline);
 await page.locator('.settings-details summary').click();assert.deepEqual(await bounds(),baseline);
 const downloadPromise=page.waitForEvent('download');await page.locator('#download-zip').click();const download=await downloadPromise;await download.path();await page.waitForFunction(()=>document.querySelector('#zip-status').textContent.includes('已打包 30'));
 assert.deepEqual(await bounds(),baseline);
 const bottom=await page.evaluate(()=>{const a=document.querySelector('.work-area').getBoundingClientRect(),m=document.querySelector('#message').getBoundingClientRect();return {area:a.bottom,message:m.bottom};});assert.ok(bottom.message<=bottom.area+1,'message must remain inside fixed panel');
 await page.locator('.workspace').screenshot({path:'.playwright/fixed-height-results.png',animations:'disabled'});
 await page.setViewportSize({width:1000,height:480});await page.locator('#download-zip').scrollIntoViewIfNeeded();const zipBox=await page.locator('#download-zip').boundingBox();assert.ok(zipBox.y>=0&&zipBox.y+zipBox.height<=480);assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight),480);
 for(const width of [1340,1000,800])for(const height of [480,700,900]){
  await page.setViewportSize({width,height});await page.locator('.settings-details summary').evaluate(n=>n.closest('details').open=false);
  const b=await bounds();assert.equal(b.overflow,false);assert.ok(b.document<=height,`document taller than viewport at ${width}x${height}`);
  await page.mouse.move(20,20);await page.mouse.wheel(0,400);assert.equal(await page.evaluate(()=>scrollY),0);
  const footer=await page.locator('footer').boundingBox();assert.ok(footer.y>=0&&footer.y+footer.height<=height+1);
  for(const mode of ['convert','compress','svg']){await page.locator('#'+mode+'-tab').click();assert.deepEqual(await bounds(),b,`${width}x${height} ${mode}`);}
  await page.locator('#compress-tab').click();const before=await bounds();await page.locator('[name="compression-method"][value="auto"]').check();assert.deepEqual(await bounds(),before);await page.locator('[name="compression-method"][value="target"]').check();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.locator('#start').scrollIntoViewIfNeeded();const start=await page.locator('#start').boundingBox();assert.ok(start.y>=0&&start.y+start.height<=height);
 }
 for(const width of [390,320]){
  await page.setViewportSize({width,height:844});await page.locator('#svg-tab').click();
  await page.locator('#file-input').setInputFiles(seven);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.equal(await page.locator('.workspace').evaluate(n=>getComputedStyle(n).height==='auto'||n.getBoundingClientRect().height>560),true);
 }
 await page.setViewportSize({width:1340,height:894});await page.locator('#compress-tab').click();
 const png=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=32;c.getContext('2d').fillRect(0,0,32,32);return c.toDataURL().split(',')[1];}),'base64');
 await page.locator('#file-input').setInputFiles(Array.from({length:7},(_,i)=>({name:`截圖 2026-12-03 ${i+1}.png`,mimeType:'image/png',buffer:png})));
 await page.screenshot({path:'.playwright/fixed-height-desktop.png',fullPage:true,animations:'disabled'});
 assert.deepEqual(errors,[]);console.log('PASS: fixed workbench and document height for empty/7/30 files, completed results, previews, details and ZIP; nine desktop sizes without document scrolling; footer visible; 150 KB preset; mobile reflow');
}finally{await browser.close();}
