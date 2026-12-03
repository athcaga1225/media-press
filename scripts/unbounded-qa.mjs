import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
try {
 const page=await browser.newPage({viewport:{width:1440,height:1100}});
 page.setDefaultTimeout(60000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.SITE_URL||'http://127.0.0.1:5174');
 await page.evaluate(()=>document.fonts.ready);
 const fixture=await page.evaluate(async()=>{
  const canvas=document.createElement('canvas');canvas.width=320;canvas.height=240;
  const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(320,240);let seed=7;
  for(let i=0;i<pixels.data.length;i+=4){seed=(seed*1664525+1013904223)>>>0;pixels.data[i]=seed%256;pixels.data[i+1]=(i/4)%256;pixels.data[i+2]=(seed>>>16)%256;pixels.data[i+3]=255;}
  ctx.putImageData(pixels,0,0);const url=canvas.toDataURL('image/jpeg',.98);return url.split(',')[1];
 });
 if(!process.env.SITE_URL){
 const results=await page.evaluate(async fixture=>{
  const {processMedia,stopEngine}=await import('/src/engine.js');
  const signal=new AbortController().signal,report=()=>{},results=[];
  const jpg=new File([Uint8Array.from(atob(fixture),c=>c.charCodeAt(0))],'sample.jpg',{type:'image/jpeg'});
  const bitmap=await createImageBitmap(jpg),canvas=new OffscreenCanvas(bitmap.width,bitmap.height);canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
  for(const format of ['jpg','webp']){
   const file=format==='jpg'?jpg:new File([await canvas.convertToBlob({type:'image/webp',quality:1})],'sample.webp',{type:'image/webp'});
   const sizes=[];
   for(const level of ['high','balanced','small']){
    const r=await processMedia(file,'original',null,signal,report,{level}),image=await createImageBitmap(r.blob);
    if(r.size>file.size||!r.unbounded||!r.met||image.width!==320||image.height!==240)throw new Error('image size or dimensions changed');
    sizes.push(r.size);image.close();
   }
   if(sizes[0]<sizes[1]||sizes[1]<sizes[2])throw new Error('compression levels are reversed');
   results.push({format,input:file.size,sizes});
  }
  const alpha=new OffscreenCanvas(40,20),ctx=alpha.getContext('2d');ctx.fillStyle='rgba(180,30,90,0.5)';ctx.fillRect(10,5,20,10);
  const png=new File([await alpha.convertToBlob({type:'image/png'})],'alpha.png',{type:'image/png'});
  const r=await processMedia(png,'original',null,signal,report);
  const decoded=await createImageBitmap(r.blob),actual=new OffscreenCanvas(40,20);actual.getContext('2d').drawImage(decoded,0,0);decoded.close();
  const before=ctx.getImageData(0,0,40,20).data,after=actual.getContext('2d').getImageData(0,0,40,20).data;
  if(!before.every((n,i)=>n===after[i])||r.size>png.size||!r.unbounded)throw new Error('PNG pixels or alpha changed');
  results.push({format:'png',input:png.size,output:r.size,lossless:true});
  let rejected=false;try{await processMedia(new File(['video'],'sample.mp4'),'original',null,signal,report);}catch(e){rejected=e.message.includes('僅支援');}if(!rejected)throw new Error('unbounded video accepted');
  const {FFmpeg}=await import('/node_modules/@ffmpeg/ffmpeg/dist/esm/index.js');const f=new FFmpeg();
  const response=await fetch('/engine/ffmpeg-core.wasm.bin'),wasmURL=URL.createObjectURL(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).blob());
  await f.load({coreURL:location.origin+'/engine/ffmpeg-core.js',wasmURL});URL.revokeObjectURL(wasmURL);
  async function animation(blob){const d=new ImageDecoder({data:await blob.arrayBuffer(),type:blob.type});await d.tracks.ready;let duration=0;const pixels=[];for(let i=0;i<d.tracks.selectedTrack.frameCount;i++){const {image}=await d.decode({frameIndex:i});duration+=image.duration||0;const c=new OffscreenCanvas(image.displayWidth,image.displayHeight);c.getContext('2d').drawImage(image,0,0);pixels.push([...c.getContext('2d').getImageData(0,0,80,60).data]);image.close();}d.close();return {duration,pixels};}
  for(const format of ['gif','webp']){
   const opts=format==='webp'?['-c:v','libwebp_anim','-lossless','1']:[];
   const code=await f.exec(['-f','lavfi','-i','testsrc=size=80x60:rate=6:duration=1','-y',...opts,'fixture.'+format]);if(code)throw new Error('fixture encoding failed');
   const file=new File([await f.readFile('fixture.'+format)],'fixture.'+format,{type:'image/'+format});
   const before=await animation(file),result=await processMedia(file,'original',null,signal,report),after=await animation(result.blob);
   if(result.size>file.size||!result.unbounded||before.duration!==after.duration)throw new Error('animation timing changed');
   const image=await createImageBitmap(result.blob);if(image.width!==80||image.height!==60)throw new Error('animation dimensions changed');image.close();
   if(format==='gif'&&JSON.stringify(before.pixels)!==JSON.stringify(after.pixels))throw new Error('lossless GIF pixels changed');
   results.push({format,input:file.size,output:result.size,duration:after.duration});
  }
  const controller=new AbortController();controller.abort();let cancelled=false;try{await processMedia(jpg,'original',null,controller.signal,report);}catch(e){cancelled=e.name==='AbortError';}if(!cancelled)throw new Error('abort ignored');
  f.terminate();stopEngine();return results;
 },fixture);console.log(JSON.stringify(results));
 }
 await page.locator('[name="compression-method"][value="auto"]').check();
 assert.equal(await page.locator('#compression-target').isVisible(),false);
 assert.equal(await page.locator('#quality-settings').isVisible(),true);
 assert.equal(await page.locator('#target').isDisabled(),true);
 await page.locator('#file-input').setInputFiles({name:'photo.jpg',mimeType:'image/jpeg',buffer:Buffer.from(fixture,'base64')});
 await page.locator('#compression-level').selectOption('small');
 await page.locator('#start').click();
 await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('處理完成'));
 assert.match(await page.locator('.file-status').textContent(),/已壓縮.*減少/);
 assert.doesNotMatch(await page.locator('.file-status').textContent(),/目標|達標|NaN/);
 assert.equal(await page.locator('.download').getAttribute('download'),'photo.jpg');
 await page.locator('.workspace').screenshot({path:'.playwright/panel-result.png',animations:'disabled'});
 await page.locator('[name="compression-method"][value="target"]').check();
 await page.locator('#target').fill('1');await page.locator('#start').click();
 await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('處理完成'));
 assert.match(await page.locator('.file-status').textContent(),/目標 1.00 KB/);
 await page.locator('#clear').click();
 await page.locator('#file-input').setInputFiles({name:'video.mp4',mimeType:'video/mp4',buffer:Buffer.from('video')});
 await page.locator('[name="compression-method"][value="auto"]').check();assert.equal(await page.locator('#start').isDisabled(),true);assert.equal(await page.locator('#ready-hint').isVisible(),true);
 await page.locator('#clear').click();
 for(const width of [1440,1000,800,720,390,320]){
  await page.setViewportSize({width,height:1000});
  for(const mode of ['compress','convert','svg']){
   await page.locator('#'+mode+'-tab').click();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${width} ${mode} overflow`);
   if(mode==='compress')assert.equal(await page.locator('#quality-settings').isVisible(),true);
   else assert.equal(await page.locator('#compression-method').isVisible(),false);
  }
 }
 await page.setViewportSize({width:1440,height:1100});await page.locator('#compress-tab').click();await page.locator('[name="compression-method"][value="target"]').check();
 await page.locator('#target').fill('400');
 const queue=await page.locator('.queue-section').boundingBox(),settings=await page.locator('.settings').boundingBox(),drop=await page.locator('#dropzone').boundingBox();
 assert.ok(queue.y>=drop.y+drop.height);assert.ok(settings.x>drop.x+drop.width);
 await page.locator('.workspace').screenshot({path:'.playwright/panel-desktop.png',animations:'disabled'});
 await page.setViewportSize({width:390,height:844});await page.locator('.workspace').screenshot({path:'.playwright/panel-mobile.png',animations:'disabled'});
 assert.deepEqual(errors,[]);console.log('PASS: unbounded formats, UI processing, target regression, six widths, three modes');
}finally{await browser.close();}
