import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
const browser = await chromium.launch({ executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true });
try {
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:5174');
  const results=await page.evaluate(async()=>{
    const before=await import('/tests/fixtures/webp-full-frame-baseline.js');
    const after=await import('/src/engine.js');
    const { FFmpeg }=await import('/node_modules/@ffmpeg/ffmpeg/dist/esm/index.js');
    const f=new FFmpeg();const resp=await fetch('/engine/ffmpeg-core.wasm.bin');
    const url=URL.createObjectURL(await new Response(resp.body.pipeThrough(new DecompressionStream('gzip'))).blob());
    await f.load({coreURL:location.origin+'/engine/ffmpeg-core.js',wasmURL:url});URL.revokeObjectURL(url);
    const canvas=new OffscreenCanvas(384,256),ctx=canvas.getContext('2d');
    const originals=[];
    for(let i=0;i<20;i++){
      ctx.fillStyle='#f8fafc';ctx.fillRect(0,0,384,256);
      ctx.fillStyle='#1f2937';ctx.fillRect(0,0,384,38);
      ctx.fillStyle='#fff';ctx.font='16px sans-serif';ctx.fillText('Precision test / MOV to WebP',16,25);
      ctx.fillStyle='#315fe9';ctx.font='24px sans-serif';ctx.fillText('Same size. More detail.',20,82);
      ctx.fillStyle='#374151';ctx.font='13px sans-serif';ctx.fillText('Fine text and thin lines should remain readable.',20,111);
      for(let line=0;line<12;line++){ctx.fillStyle=line%2?'#94a3b8':'#e2e8f0';ctx.fillRect(20,132+line*3,260,1);}
      ctx.fillStyle='#315fe9';ctx.fillRect(20+i*12,194,24,24);
      ctx.fillStyle='#25324a';ctx.font='12px sans-serif';ctx.fillText('Frame '+i,300,235);
      originals.push(ctx.getImageData(0,0,384,256).data);
      const blob=await canvas.convertToBlob({type:'image/png'});
      await f.writeFile(`source-${String(i).padStart(3,'0')}.png`,new Uint8Array(await blob.arrayBuffer()));
    }
    const code=await f.exec(['-y','-framerate','10','-i','source-%03d.png','-c:v','png','-pix_fmt','rgba','source.mov']);
    if(code!==0)throw new Error('fixture generation failed');
    const bytes=await f.readFile('source.mov');
    const file=new File([bytes],'quality-comparison.mov',{type:'video/quicktime'});
    f.terminate();
    async function score(blob){
      const d=new ImageDecoder({data:await blob.arrayBuffer(),type:'image/webp'});await d.tracks.ready;
      const count=d.tracks.selectedTrack.frameCount,frames=[];let end=0;
      for(let i=0;i<count;i++){const {image}=await d.decode({frameIndex:i});ctx.clearRect(0,0,384,256);ctx.drawImage(image,0,0);frames.push({start:end,pixels:ctx.getImageData(0,0,384,256).data});end+=image.duration;image.close();}
      d.close();let sum=0;
      for(let i=0;i<20;i++){let frame=frames[0];for(const candidate of frames)if(candidate.start<=i*100000)frame=candidate;const p=frame.pixels,original=originals[i];for(let n=0;n<p.length;n+=4)for(let c=0;c<3;c++)sum+=(p[n+c]-original[n+c])**2;}
      const mse=sum/(20*384*256*3);return {frames:count,duration:end/1000000,mse,psnr:mse===0?"lossless":10*Math.log10(255**2/mse),width:384,height:256};
    }
    const results=[];
    for(const target of [5000,10000,60000]){
      const a=await before.processMedia(file,'webp',target,new AbortController().signal,()=>{});before.stopEngine();
      const b=await after.processMedia(file,'webp',target,new AbortController().signal,()=>{});after.stopEngine();
      results.push({fixture:'synthetic screen recording',sourceBytes:bytes.length,target,before:{bytes:a.size,met:a.met,quality:a.quality,...await score(a.blob)},after:{bytes:b.size,met:b.met,quality:b.quality,lossless:!!b.lossless,...await score(b.blob)}});
    }
    // High-cap mode must consider true lossless, not just a quality=100 lossy encode.
    const lossless=await after.processMedia(file,'webp',400000,new AbortController().signal,()=>{});after.stopEngine();
    results.push({case:'lossless candidate',bytes:lossless.size,met:lossless.met,lossless:!!lossless.lossless,...await score(lossless.blob)});
    return results;
  });
  await mkdir('.playwright',{recursive:true});
  await writeFile('.playwright/webp-quality.json',JSON.stringify(results,null,2));
  console.log(JSON.stringify(results,null,2));
  for(const r of results){
    if(r.after){if(r.after.met !== (r.after.bytes<=r.target)||Math.abs(r.after.duration-2)>.01)throw new Error('byte-cap or timing regression');if(r.before.met&&(!r.after.met||r.after.mse>r.before.mse))throw new Error('quality regression at the same budget');}
    else if(!r.lossless||!r.met)throw new Error('lossless mode not selected');
  }
} finally {await browser.close();}
