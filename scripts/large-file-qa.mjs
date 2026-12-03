import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1280,height:1000}});page.setDefaultTimeout(90000);
 await page.goto('http://127.0.0.1:5174');
 const results=await page.evaluate(async()=>{
  const {FFmpeg}=await import('/node_modules/@ffmpeg/ffmpeg/dist/esm/index.js');
  const {processMedia,stopEngine}=await import('/src/engine.js');
  const f=new FFmpeg();const resp=await fetch('/engine/ffmpeg-core.wasm.bin');const wasmURL=URL.createObjectURL(await new Response(resp.body.pipeThrough(new DecompressionStream('gzip'))).blob());
  await f.load({coreURL:location.origin+'/engine/ffmpeg-core.js',wasmURL});URL.revokeObjectURL(wasmURL);
  if(await f.exec(['-f','lavfi','-i','testsrc=size=160x120:rate=12:duration=1','-c:v','libx264','-pix_fmt','yuv420p','source.mov'])!==0)throw new Error('fixture failed');
  const movie=await f.readFile('source.mov');f.terminate();
  // A valid ISO-BMFF free box grows input size without manufacturing extra
  // frames or changing duration. This verifies input I/O, not heavy-video speed.
  function padded(size,name='large.mov'){
   const padding=size-movie.length,header=new Uint8Array(8);new DataView(header.buffer).setUint32(0,padding,false);header.set(new TextEncoder().encode('free'),4);
   const parts=[movie,header],chunk=new Uint8Array(1024*1024);let remaining=padding-8;
   while(remaining){const n=Math.min(remaining,chunk.length);parts.push(n===chunk.length?chunk:chunk.subarray(0,n));remaining-=n;}
   return new File(parts,name,{type:'video/quicktime'});
  }
  const large=padded(150_000_000),native=File.prototype.arrayBuffer;let fullInputReads=0;
  File.prototype.arrayBuffer=function(){if(this.name==='large.mov'){fullInputReads++;throw new Error('full input copy is forbidden in this test');}return native.call(this);};
  const results=[];
  try{
   for(const output of ['webp','gif']){
    const progress=[];const r=await processMedia(large,output,10000,new AbortController().signal,text=>progress.push(text));
    const d=new ImageDecoder({data:await r.blob.arrayBuffer(),type:r.blob.type});await d.tracks.ready;const {image}=await d.decode({frameIndex:0});
    results.push({inputBytes:large.size,output,bytes:r.size,met:r.met,width:image.displayWidth,height:image.displayHeight,progress:progress.filter(x=>x.includes('已處理')||x.includes('已讀取')),fullInputReads});image.close();d.close();
   }
  }finally{File.prototype.arrayBuffer=native;stopEngine();}
  // Exercise UI acceptance and visible rejection with the same file selected twice.
  document.querySelector('#convert-tab').click();
  const select=file=>{const transfer=new DataTransfer();transfer.items.add(file);const input=document.querySelector('#file-input');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));};
  select(large);results.push({case:'UI accepted',count:document.querySelector('#count').textContent,feedback:document.querySelector('#file-feedback').textContent,largeThumbnail:!!document.querySelector('.large-media')});
  document.querySelector('#clear').click();const oversized=padded(500_000_001,'too-large.mov');select(oversized);select(oversized);
  results.push({case:'UI rejected',count:document.querySelector('#count').textContent,feedback:document.querySelector('#file-feedback').textContent,visible:!document.querySelector('#file-feedback').hidden,role:document.querySelector('#file-feedback').getAttribute('role')});
  select(large);return results;
 });
 for(const r of results){if(r.output){assert.equal(r.fullInputReads,0);assert.equal(r.width,160);assert.equal(r.height,120);assert.ok(r.bytes>0);assert.ok(r.progress.length>0);}if(r.case==='UI accepted'){assert.equal(r.count,'1');assert.equal(r.largeThumbnail,true);}if(r.case==='UI rejected'){assert.equal(r.count,'0');assert.equal(r.visible,true);assert.equal(r.role,'alert');assert.match(r.feedback,/500 MB/);}}
 await page.locator('#target').fill('10');await page.locator('#start').click();await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('處理完成'));assert.equal(await page.locator('.download').count(),1);
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'.playwright/large-mobile.png',fullPage:true,animations:'disabled'});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 console.log(JSON.stringify(results,null,2));await writeFile('.playwright/large-file-results.json',JSON.stringify(results,null,2));
}finally{await browser.close();}
