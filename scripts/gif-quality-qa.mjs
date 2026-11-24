import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
try {
  const page=await browser.newPage();await page.goto('http://127.0.0.1:5174');
  page.on('pageerror',e=>console.log('PAGE ERROR',e.message));
  const results=await page.evaluate(async()=>{
    const {processMedia,stopEngine}=await import('/src/engine.js');
    const {searchQuality}=await import('/src/search.js');
    const {gifTimeline,optimizeGifCandidates}=await import('/src/gif-optimizer.js');
    const {FFmpeg}=await import('/node_modules/@ffmpeg/ffmpeg/dist/esm/index.js');
    const f=new FFmpeg();const resp=await fetch('/engine/ffmpeg-core.wasm.bin');
    const wasmURL=URL.createObjectURL(await new Response(resp.body.pipeThrough(new DecompressionStream('gzip'))).blob());
    await f.load({coreURL:location.origin+'/engine/ffmpeg-core.js',wasmURL});URL.revokeObjectURL(wasmURL);
    const canvas=new OffscreenCanvas(320,240),ctx=canvas.getContext('2d'),originals=[];
    for(let i=0;i<12;i++){
      ctx.fillStyle='#f8fafc';ctx.fillRect(0,0,320,240);
      ctx.fillStyle='#25324a';ctx.fillRect(0,0,320,36);ctx.fillStyle='#fff';ctx.font='15px sans-serif';ctx.fillText('GIF / Same size. Better detail.',12,24);
      ctx.fillStyle='#315fe9';ctx.font='22px sans-serif';ctx.fillText('Keep the details.',15,80);
      const gradient=ctx.createLinearGradient(15,0,270,0);gradient.addColorStop(0,'#315fe9');gradient.addColorStop(1,'#eec9ff');ctx.fillStyle=gradient;ctx.fillRect(15,100,270,60);
      ctx.fillStyle='#334155';ctx.font='12px sans-serif';ctx.fillText('Fine text, gradients, a moving shape.',15,185);
      ctx.fillStyle='#315fe9';ctx.fillRect(15+i*21,200,18,18);
      originals.push(ctx.getImageData(0,0,320,240).data);
      const blob=await canvas.convertToBlob({type:'image/png'});await f.writeFile(`frame-${String(i).padStart(3,'0')}.png`,new Uint8Array(await blob.arrayBuffer()));
    }
    let code=await f.exec(['-y','-framerate','10','-i','frame-%03d.png','-c:v','png','-pix_fmt','rgba','source.mov']);if(code!==0)throw new Error('fixture failed');
    const source=new File([await f.readFile('source.mov')],'source.mov',{type:'video/quicktime'});
    async function oldGif(target){
      return searchQuality(async q=>{
        const colors=Math.round(q);
        const filter=`[0:v]split[a][b];[a]palettegen=max_colors=${colors}:reserve_transparent=1[p];[b][p]paletteuse=dither=sierra2_4a[v]`;
        const code=await f.exec(['-y','-i','source.mov','-filter_complex',filter,'-map','[v]','-fps_mode','passthrough','-loop','0','old.gif']);if(code!==0)throw new Error('baseline failed');
        const blob=new Blob([await f.readFile('old.gif')],{type:'image/gif'});return {blob,size:blob.size};
      },target,4,256,6);
    }
    async function score(blob){
      const timing=gifTimeline(new Uint8Array(await blob.arrayBuffer()));
      const d=new ImageDecoder({data:await blob.arrayBuffer(),type:'image/gif'});await d.tracks.ready;
      const images=[];
      for(let i=0;i<timing.frames.length;i++){const {image}=await d.decode({frameIndex:i});ctx.clearRect(0,0,320,240);ctx.drawImage(image,0,0);images.push(ctx.getImageData(0,0,320,240).data);image.close();}d.close();
      let sum=0;for(let i=0;i<12;i++){let index=0;for(let j=1;j<timing.frames.length;j++)if(timing.frames[j].start<=i*100)index=j;const a=originals[i],b=images[index];for(let k=0;k<a.length;k+=4)for(let c=0;c<3;c++)sum+=(a[k+c]-b[k+c])**2;}
      const hashes=Array.from({length:12},(_,i)=>{let index=0;for(let j=1;j<timing.frames.length;j++)if(timing.frames[j].start<=i*100)index=j;let hash=2166136261;for(const value of images[index])hash=Math.imul(hash^value,16777619);return hash>>>0;});
      return {hashes,mse:sum/(12*320*240*3),frames:timing.frames.length,duration:timing.duration,width:timing.width,height:timing.height};
    }
    const results=[];
    for(const target of [8000,16000]){
      const before=await oldGif(target);const after=await processMedia(source,'gif',target,new AbortController().signal,()=>{});stopEngine();
      results.push({target,before:{bytes:before.size,met:before.met,...await score(before.blob)},after:{bytes:after.size,met:after.met,colors:after.colors,lossy:after.lossy,...await score(after.blob)}});
    }
    // Original GIF path: structural optimization must not change displayed pixels.
    const original=await oldGif(1000000);
    const originalFile=new File([original.blob],'original.gif',{type:'image/gif'});
    const optimized=await optimizeGifCandidates([originalFile],1000000,new AbortController().signal,()=>{},{original:true});
    results.push({case:'lossless original GIF',before:{bytes:original.size,...await score(original.blob)},after:{bytes:optimized.size,met:optimized.met,lossless:optimized.lossless,...await score(optimized.blob)}});
    // Transparent full-canvas GIF: delta optimization must preserve compositing.
    for(let i=0;i<12;i++){
      ctx.clearRect(0,0,320,240);ctx.fillStyle=i%2?'#315fe9':'#e85b36';ctx.fillRect(15+i*20,90,24,24);
      const blob=await canvas.convertToBlob({type:'image/png'});await f.writeFile(`alpha-${String(i).padStart(3,'0')}.png`,new Uint8Array(await blob.arrayBuffer()));
    }
    code=await f.exec(['-y','-framerate','10','-i','alpha-%03d.png','-filter_complex','[0:v]split[a][b];[a]palettegen=reserve_transparent=1[p];[b][p]paletteuse[v]','-map','[v]','-gifflags','0','-loop','0','alpha.gif']);if(code!==0)throw new Error('alpha fixture failed');
    const alpha=new Blob([await f.readFile('alpha.gif')],{type:'image/gif'});
    const alphaResult=await optimizeGifCandidates([alpha],1000000,new AbortController().signal,()=>{},{original:true});
    results.push({case:'transparent GIF',before:await score(alpha),after:{lossless:alphaResult.lossless,...await score(alphaResult.blob)}});
    // Abort terminates the optimizer Worker, including during an active job.
    const controller=new AbortController();let aborted=false;
    const job=optimizeGifCandidates([originalFile],100,new AbortController().signal,()=>{});
    // Exercise cancellation with an already-aborted signal without retaining a Worker.
    controller.abort();try{await optimizeGifCandidates([originalFile],100,controller.signal,()=>{});}catch(e){aborted=e.name==='AbortError';}
    const impossible=await job;
    const activeController=new AbortController(),NativeWorker=window.Worker;let activeAborted=false;
    window.Worker=class extends NativeWorker{constructor(...args){super(...args);setTimeout(()=>activeController.abort(),0);}};
    try{await optimizeGifCandidates([originalFile],100,activeController.signal,()=>{});}catch(e){activeAborted=e.name==='AbortError';}finally{window.Worker=NativeWorker;}
    if(!activeAborted)throw new Error('active GIF worker did not abort');
    results.push({case:'bounds and cancellation',aborted,bytes:impossible.size,met:impossible.met});
    f.terminate();return results;
  });
  console.log(JSON.stringify(results,(key,value)=>key==='hashes'?undefined:value,2));await writeFile('.playwright/gif-quality.json',JSON.stringify(results,null,2));
  for(const r of results){
    if(r.target){if(r.after.met!==(r.after.bytes<=r.target)||r.after.width!==320||r.after.height!==240||r.after.duration!==1200)throw new Error('GIF size or timing regression');if(r.before.met&&(!r.after.met||r.after.mse>r.before.mse))throw new Error('GIF quality regression');}
    if(['lossless original GIF','transparent GIF'].includes(r.case)&&(!r.after.lossless||JSON.stringify(r.after.hashes)!==JSON.stringify(r.before.hashes)))throw new Error('lossless GIF changed pixels');
    if(r.case==='bounds and cancellation'&&(!r.aborted||r.met))throw new Error('cancellation or impossible-cap regression');
  }
}finally{await browser.close();}
