import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const url='http://127.0.0.1:5174/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5174','--strictPort'],{stdio:'ignore'});
let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch(url)).ok)break}catch{};if(i===59)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,500))}
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage();
 await page.goto(url);
 const result=await page.evaluate(async()=>{
  const {processMedia,stopEngine}=await import('/src/engine.js');
  const {gifTimeline}=await import('/src/gif-optimizer.js');
  const {FFmpeg}=await import('/node_modules/@ffmpeg/ffmpeg/dist/esm/index.js');
  const f=new FFmpeg();
  const response=await fetch('/engine/ffmpeg-core.wasm.bin');
  const wasmURL=URL.createObjectURL(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).blob());
  let source;
  try{
   await f.load({coreURL:location.origin+'/engine/ffmpeg-core.js',wasmURL});
   const canvas=new OffscreenCanvas(160,96),ctx=canvas.getContext('2d');
   for(let i=0;i<12;i++){
    ctx.fillStyle='#edf0f5';ctx.fillRect(0,0,160,96);
    ctx.fillStyle='#505dd9';ctx.fillRect(8+i*9,28,22,22);
    ctx.fillStyle='#222';ctx.font='12px sans-serif';ctx.fillText('Media Press '+i,8,80);
    const blob=await canvas.convertToBlob({type:'image/png'});
    await f.writeFile('frame-'+String(i).padStart(2,'0')+'.png',new Uint8Array(await blob.arrayBuffer()));
   }
   if(await f.exec(['-y','-framerate','10','-i','frame-%02d.png','-c:v','libx264','-pix_fmt','yuv420p','source.mp4'])!==0)throw Error('fixture encoding failed');
   source=new File([await f.readFile('source.mp4')],'source.mp4',{type:'video/mp4'});
  }finally{f.terminate();URL.revokeObjectURL(wasmURL)}
  const results=[];
  try{
   for(const scenario of ['tight','loose'])for(const format of ['mp4','webp','gif']){
    const target=scenario==='loose'?100000:format==='mp4'?Math.max(1000,Math.floor(source.size*.65)):4000;
    const start=performance.now(),reports=[];
    const out=await processMedia(source,format==='mp4'&&scenario==='loose'?'original':format,target,new AbortController().signal,s=>reports.push(s));
    let width,height,frames,duration;
    if(format==='gif'){const timing=gifTimeline(new Uint8Array(await out.blob.arrayBuffer()));({width,height,duration}=timing);frames=timing.frames.length;}
    else if(format==='webp'){const decoder=new ImageDecoder({data:await out.blob.arrayBuffer(),type:'image/webp'});try{await decoder.tracks.ready;frames=decoder.tracks.selectedTrack.frameCount;duration=0;for(let i=0;i<frames;i++){const {image}=await decoder.decode({frameIndex:i});width=image.displayWidth;height=image.displayHeight;duration+=(image.duration||0)/1000;image.close()}}finally{decoder.close()}}
    else {const video=document.createElement('video'),url=URL.createObjectURL(out.blob);try{await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(Error('MP4 metadata failed'));video.src=url});width=video.videoWidth;height=video.videoHeight;duration=video.duration*1000}finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url)}}
    results.push({scenario,format,target,size:out.blob.size,met:out.met,width,height,frames,durationMs:duration,elapsedMs:Math.round(performance.now()-start),attempts:out.attempts,encodingReports:reports.filter(s=>/正在嘗試第|正在產生 GIF|正在壓縮 GIF：第/.test(s)).length});
   }
    // Cancel an actual encode and verify a new job can use a fresh engine.
    const aborter=new AbortController();let canceled=false;
    try{await processMedia(source,'webp',1000,aborter.signal,s=>{if(s.includes('正在嘗試第')){aborter.abort();stopEngine()}})}catch(err){if(!aborter.signal.aborted)throw err;canceled=true}
    if(!canceled)throw Error('Cancel regression: encoding did not stop');
    const retry=await processMedia(source,'webp',100000,new AbortController().signal,()=>{});
    if(!retry.met||retry.blob.size===0)throw Error('Cancel regression: retry failed');
  }finally{stopEngine()}
  return {sourceBytes:source.size,results,cancelAndRetry:true};
 });
 console.log('Media benchmark '+JSON.stringify(result));
 for(const r of result.results){assert.equal(r.width,160);assert.equal(r.height,96);assert.ok(r.size>0);assert.equal(r.met,r.size<=r.target);assert.ok(Math.abs(r.durationMs-1200)<=120,'duration '+JSON.stringify(r));if(r.frames!==undefined)assert.equal(r.frames,12);}
 assert.equal(result.cancelAndRetry,true);
}finally{await browser?.close();server.kill('SIGTERM')}
