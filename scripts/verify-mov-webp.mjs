import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
const dir=await mkdtemp(join(tmpdir(),'webp-mov-'));
const url='http://127.0.0.1:5174/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5174','--strictPort'],{stdio:'ignore'});
let browser;
const w=640,h=360,fps=12,seconds=3;
const cases=[
 {name:'h264',extension:'mp4',codec:['-c:v','libx264','-preset','fast','-crf','16','-pix_fmt','yuv420p']},
 {name:'prores422',extension:'mov',codec:['-c:v','prores_ks','-profile:v','2','-pix_fmt','yuv422p10le']},
 {name:'prores4444',extension:'mov',codec:['-c:v','prores_ks','-profile:v','4','-pix_fmt','yuva444p10le']},
 {name:'prores4444-alpha',extension:'mov',alpha:true,codec:['-c:v','prores_ks','-profile:v','4','-pix_fmt','yuva444p10le']}
];
const ff=(args)=>execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args],{maxBuffer:32*1024*1024});
try{
 for(let i=0;i<60;i++){try{if((await fetch(url)).ok)break}catch{}if(i===59)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,500))}
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage();
 await page.goto(url);
 await page.evaluate(async()=>{window.qa=await import('/src/engine.js')});
 const results=[];
 for(const c of cases){
  const path=join(dir,c.name+'.'+c.extension);
  const filter=c.alpha?"format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(X,W/4),0,if(lt(X,W/2),128,255))'":null;
  ff(['-f','lavfi','-i','testsrc2=size='+w+'x'+h+':rate='+fps,'-t',String(seconds),...(filter?['-vf',filter]:[]),...c.codec,'-threads','2',path]);
  // Decode exact source with native FFmpeg instead of assuming HTML video
  // can decode every ProRes profile. Compare representative RGBA frames.
  const frames=[0,Math.floor(fps*seconds/2),fps*seconds-1];
  const raw=ff(['-i',path,'-vf',"select='eq(n,0)+eq(n,"+frames[1]+")+eq(n,"+frames[2]+")'",'-fps_mode','passthrough','-pix_fmt','rgba','-f','rawvideo','pipe:1']);
  assert.equal(raw.length,w*h*4*frames.length);
  const data=await readFile(path);
  await page.evaluate(({bytes,name,reference})=>{
   const from64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
   window.source=new File([from64(bytes)],name);
   window.reference=from64(reference);
  },{bytes:data.toString('base64'),name:c.name+'.'+c.extension,reference:raw.toString('base64')});
  const row={case:c.name,sourceBytes:data.length,target:400000};
  for(const strategy of ['fast','auto']){
   const r=await page.evaluate(async({strategy,w,h,frames,alpha})=>{
    const start=performance.now(),passes=[];
    let out;
    try{
     out=await window.qa.processMedia(window.source,'webp',400000,new AbortController().signal,msg=>{if(msg.includes('正在嘗試第'))passes.push(performance.now()-start)},{webpStrategy:strategy});
     const elapsed=performance.now()-start;
     const d=new ImageDecoder({data:await out.blob.arrayBuffer(),type:'image/webp'});
     const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d',{willReadFrequently:true});
     let width,height,duration=0,rgb=0,alphaError=0,n=0,an=0,transparent=0,semi=0;
     try{
      await d.tracks.ready;const count=d.tracks.selectedTrack.frameCount;
      for(let i=0;i<count;i++){
       const {image}=await d.decode({frameIndex:i});
       try{
        width=image.displayWidth;height=image.displayHeight;duration+=(image.duration||0)/1000;
        const index=frames.indexOf(i);if(index<0)continue;
        ctx.clearRect(0,0,w,h);ctx.drawImage(image,0,0);
        const a=ctx.getImageData(0,0,w,h).data,b=window.reference,off=index*w*h*4;
        for(let p=0;p<a.length;p+=4){
         const expected=b[off+p+3],actual=a[p+3];alphaError+=(actual-expected)**2;an++;
         if(actual===0)transparent++;else if(actual<255)semi++;
         if(expected>0){for(let k=0;k<3;k++){rgb+=(a[p+k]-b[off+p+k])**2;n++}}
        }
       }finally{image.close()}
      }
      return {strategy,bytes:out.size,met:out.met,quality:out.quality,effort:out.compressionLevel,lossless:!!out.lossless,encodeMs:Math.round(elapsed),passMs:passes.map((v,i)=>Math.round((passes[i+1]??elapsed)-v)),width,height,frames:count,durationMs:duration,rgbMse:rgb/Math.max(1,n),alphaMse:alphaError/Math.max(1,an),transparent,semi};
     }finally{d.close()}
    }finally{window.qa.stopEngine()}
   },{strategy,w,h,frames,alpha:!!c.alpha});
   assert.equal(r.width,w);assert.equal(r.height,h);assert.equal(r.frames,fps*seconds);assert.ok(Math.abs(r.durationMs-seconds*1000)<=100);assert.equal(r.met,r.bytes<=row.target);
   if(c.alpha){assert.ok(r.transparent>0&&r.semi>0,'transparent or semi-transparent pixels lost');assert.ok(r.alphaMse<16,'alpha distortion '+r.alphaMse)}
   else assert.equal(r.transparent+r.semi,0);
   row[strategy==='fast'?'auto':'economy']=r;console.log('MOV WebP QA '+JSON.stringify({case:c.name,sourceBytes:data.length,...r}));
  }
  row.qualityGate=(!row.auto.met||row.economy.met)&&row.economy.rgbMse<=row.auto.rgbMse*1.05+.01&&(!row.auto.lossless||row.economy.lossless)&&row.economy.alphaMse<=row.auto.alphaMse*1.05+.01;
  row.speedRatio=row.auto.encodeMs/row.economy.encodeMs;
  results.push(row);console.log('MOV comparison '+JSON.stringify({case:c.name,qualityGate:row.qualityGate,speedRatio:row.speedRatio}));
 }
 console.log('MOV benchmark summary '+JSON.stringify(results));
 assert.ok(results.every(r=>r.qualityGate),'MOV quality regression: '+JSON.stringify(results.filter(r=>!r.qualityGate)));
 assert.ok(results.every(r=>r.economy.lossless||r.economy.effort!==6),'Production Level 4 route not selected');
}finally{await browser?.close();server.kill('SIGTERM');await rm(dir,{recursive:true,force:true})}
