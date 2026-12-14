import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const url='http://127.0.0.1:5174/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5174','--strictPort'],{stdio:'ignore'});
const hd=process.argv.includes('--hd');
let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch(url)).ok)break}catch{}if(i===59)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,500))}
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage();
 page.on('console',m=>{if(m.text().startsWith('WebP QA '))console.log(m.text())});
 await page.goto(url);
 const results=await page.evaluate(async hd=>{
  const {processMedia,stopEngine}=await import('/src/engine.js');
  const {FFmpeg}=await import('/node_modules/@ffmpeg/ffmpeg/dist/esm/index.js');
  const cases=[
   {name:'ad-small',width:384,height:216,frames:12,fps:10,target:12000,pattern:'ad'},
   {name:'motion-small',width:384,height:216,frames:12,fps:10,target:35000,pattern:'motion'}
  ];
  if(hd)cases.push(
   {name:'ad-720p-400KB',width:1280,height:720,frames:20,fps:10,target:400000,pattern:'ad'},
   {name:'motion-720p-400KB',width:1280,height:720,frames:20,fps:10,target:400000,pattern:'motion'}
  );
  async function fixture(c){
   const f=new FFmpeg();
   const response=await fetch('/engine/ffmpeg-core.wasm.bin');
   const wasmURL=URL.createObjectURL(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).blob());
   const canvas=new OffscreenCanvas(c.width,c.height),ctx=canvas.getContext('2d');
   const w=c.width,h=c.height;
   try{
    await f.load({coreURL:location.origin+'/engine/ffmpeg-core.js',wasmURL});
    for(let i=0;i<c.frames;i++){
     const grad=ctx.createLinearGradient(0,0,w,h);
     grad.addColorStop(0,'#f4f5f8');grad.addColorStop(.5,'#a3b7d8');grad.addColorStop(1,'#e7caba');
     ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
     if(c.pattern==='motion'){
      // Reproducible detailed moving texture, without downloading user media.
      const image=ctx.createImageData(w,h);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
       const p=(y*w+x)*4,xx=(x+i*11)%w;
       const a=Math.sin(xx*.045+y*.021),b=Math.sin(xx*.019-y*.055),n=((xx*19+y*31+(xx^y)*13)%41)-20;
       image.data[p]=128+60*a+25*b+n;image.data[p+1]=128+54*b+20*a+n;image.data[p+2]=128-50*a+22*b+n;image.data[p+3]=255;
      }
      ctx.putImageData(image,0,0);
     }
     ctx.fillStyle='#222c49';ctx.fillRect(0,0,w,h*.15);
     ctx.fillStyle='#fff';ctx.font='600 '+Math.round(h*.065)+'px sans-serif';ctx.fillText('MEDIA PRESS / WebP',w*.035,h*.10);
     ctx.fillStyle='#315fe9';ctx.font='600 '+Math.round(h*.09)+'px sans-serif';ctx.fillText('Same size. More detail.',w*.05,h*.34);
     ctx.fillStyle='#27324a';ctx.font=Math.round(h*.037)+'px sans-serif';ctx.fillText('Thin lines and small copy / Frame '+i,w*.05,h*.42);
     for(let line=0;line<15;line++){ctx.fillStyle=line%2?'#7b88a6':'#e9edf4';ctx.fillRect(w*.05,h*.48+line*h*.012,w*.70,Math.max(1,h*.003))}
     ctx.fillStyle='#315fe9';ctx.fillRect(w*.05+i*w*.7/c.frames,h*.78,w*.09,h*.10);
     const blob=await canvas.convertToBlob({type:'image/png'});
     await f.writeFile('frame-'+String(i).padStart(3,'0')+'.png',new Uint8Array(await blob.arrayBuffer()));
    }
    if(await f.exec(['-y','-framerate',String(c.fps),'-i','frame-%03d.png','-c:v','libx264','-preset','veryfast','-crf','12','-pix_fmt','yuv420p','source.mp4'])!==0)throw Error('fixture encoding failed');
    return new File([await f.readFile('source.mp4')],c.name+'.mp4',{type:'video/mp4'});
   }finally{f.terminate();URL.revokeObjectURL(wasmURL)}
  }
  async function reference(file,c,indices){
   const video=document.createElement('video'),objectUrl=URL.createObjectURL(file);
   const canvas=new OffscreenCanvas(c.width,c.height),ctx=canvas.getContext('2d',{willReadFrequently:true});
   try{
    await new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=()=>reject(Error('source video decoding failed'));video.src=objectUrl});
    const samples=[];
    for(const i of indices){
     await new Promise((resolve,reject)=>{video.onseeked=resolve;video.onerror=()=>reject(Error('source video seek failed'));video.currentTime=(i+.5)/c.fps});
     ctx.drawImage(video,0,0);samples.push(ctx.getImageData(0,0,c.width,c.height).data);
    }
    return samples;
   }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(objectUrl)}
  }
  async function score(blob,c,indices,originals){
   const d=new ImageDecoder({data:await blob.arrayBuffer(),type:'image/webp'});
   const canvas=new OffscreenCanvas(c.width,c.height),ctx=canvas.getContext('2d',{willReadFrequently:true});
   let width,height,duration=0,sum=0,count=0;
   try{
    await d.tracks.ready;
    const frames=d.tracks.selectedTrack.frameCount;
    for(let i=0;i<frames;i++){
     const {image}=await d.decode({frameIndex:i});
     try{
      width=image.displayWidth;height=image.displayHeight;duration+=(image.duration||0)/1000;
      const index=indices.indexOf(i);
      if(index>=0){
       ctx.clearRect(0,0,c.width,c.height);ctx.drawImage(image,0,0);
       const a=ctx.getImageData(0,0,c.width,c.height).data,b=originals[index];
       for(let p=0;p<a.length;p+=4)for(let channel=0;channel<3;channel++){sum+=(a[p+channel]-b[p+channel])**2;count++}
      }
     }finally{image.close()}
    }
    const mse=sum/Math.max(1,count);
    return {width,height,frames,durationMs:duration,mse,psnr:mse===0?null:10*Math.log10(255**2/mse)};
   }finally{d.close()}
  }
  const results=[];
  for(const c of cases){
   let source=await fixture(c);
   if(c.name==='motion-720p-400KB'&&source.size<1799992){
    const free=new Uint8Array(1800000-source.size);
    new DataView(free.buffer).setUint32(0,free.length);
    free.set([102,114,101,101],4);
    source=new File([source,free],source.name,{type:source.type});
   }
   const indices=[0,Math.floor(c.frames/2),c.frames-1],originals=await reference(source,c,indices);
   const row={...c,sourceBytes:source.size};
   for(const strategy of ['fast','auto']){
    const reports=[],start=performance.now();
    try{
     const out=await processMedia(source,'webp',c.target,new AbortController().signal,s=>reports.push(s),{webpStrategy:strategy});
     const encodeMs=Math.round(performance.now()-start);
     if(strategy==='auto'&&(!Number.isInteger(out.compressionLevel)||(!out.lossless&&out.compressionLevel===6)))throw Error(c.name+' production level 4 strategy was not selected');
     row[strategy==='auto'?'fast':'legacy']={bytes:out.size,met:out.met,quality:out.quality,lossless:!!out.lossless,effort:out.compressionLevel??6,encodeMs,encodingReports:reports.filter(s=>s.includes('正在嘗試第')).length,...await score(out.blob,c,indices,originals)};
     console.log('WebP QA '+JSON.stringify({case:c.name,strategy,...row[strategy==='auto'?'fast':'legacy']}));
    }finally{stopEngine()}
   }
   results.push(row);
  }
  return results;
 },hd);
 console.log('WebP comparison '+JSON.stringify(results));
 for(const r of results){
  for(const s of [r.legacy,r.fast]){
   assert.equal(s.width,r.width,r.name+' width');assert.equal(s.height,r.height,r.name+' height');
   assert.equal(s.frames,r.frames,r.name+' frame count');assert.equal(s.durationMs,r.frames/r.fps*1000,r.name+' duration');
   assert.equal(s.met,s.bytes<=r.target,r.name+' truthful cap');
  }
  if(r.legacy.met){
   assert.equal(r.fast.met,true,r.name+' fitting result regressed');
   // Same decoded source, full-resolution pixel samples. Allow at most
   // 5% MSE change (~0.21 dB PSNR), not an assurance for every real video.
   assert.ok(r.fast.mse<=r.legacy.mse*1.05+0.01,r.name+' sampled quality regressed: '+JSON.stringify(r));
   if(r.legacy.lossless)assert.equal(r.fast.lossless,true,r.name+' lossless choice regressed');
  }else if(!r.fast.met)assert.ok(r.fast.bytes<=r.legacy.bytes,r.name+' unmet minimum regressed');
 }
 assert.ok(results.some(r=>r.legacy.met&&r.fast.met),'QA needs at least one fitting comparison');
}finally{await browser?.close();server.kill('SIGTERM')}
