import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,rm,readdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
const dir=await mkdtemp(join(tmpdir(),'media-press-stress-'));
const url='http://127.0.0.1:5174/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5174','--strictPort'],{stdio:'ignore'});
let browser;
const cases=[
 {id:'720p-3s',width:1280,height:720,fps:10,seconds:3,formats:['mp4','webp','gif']},
 {id:'1080p-3s',width:1920,height:1080,fps:10,seconds:3,formats:['mp4','webp','gif']},
 {id:'720p-15s',width:1280,height:720,fps:24,seconds:15,formats:['mp4']},
];
// Sum Chromium processes on the dedicated Linux CI runner; includes shared pages,
// browser overhead and worker memory, not an isolated WASM heap measurement.
async function browserRss(){
 let total=0;
 for(const pid of await readdir('/proc')){
  if(!/^\d+$/.test(pid))continue;
  try{
   const status=await readFile('/proc/'+pid+'/status','utf8');
   if(!/^Name:\s+(chrome|chromium)[^\n]*/m.test(status))continue;
   total+=Number(status.match(/^VmRSS:\s+(\d+)/m)?.[1]||0)*1024;
  }catch{}
 }
 return total;
}
try{
 for(let i=0;i<60;i++){try{if((await fetch(url)).ok)break}catch{}if(i===59)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,500))}
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage();
 await page.goto(url);
 await page.evaluate(async()=>{window.qa=await import('/src/engine.js');window.gifQA=await import('/src/gif-optimizer.js')});
 for(const c of cases){
  const path=join(dir,c.id+'.mp4');
  // Generate a reproducible moving photographic-style test pattern with audio.
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc2=size='+c.width+'x'+c.height+':rate='+c.fps,'-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t',String(c.seconds),'-c:v','libx264','-preset','fast','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','96k','-threads','2',path]);
  const data=await readFile(path);
  await page.evaluate(({bytes,name})=>{window.stressSource=new File([Uint8Array.from(bytes)],name,{type:'video/mp4'})},{bytes:Array.from(data),name:c.id+'.mp4'});
  for(const format of c.formats){
   const target=format==='mp4'?Math.max(1000,Math.floor(data.length*.65)):format==='webp'?2000000:4000000;
   let peak=await browserRss(),base=peak,sampling=false;
   const timer=setInterval(async()=>{if(sampling)return;sampling=true;try{peak=Math.max(peak,await browserRss())}finally{sampling=false}},500);
   let result;
   try{
    result=await page.evaluate(async({format,target})=>{
     const source=window.stressSource,reports=[],start=performance.now();
     const out=await window.qa.processMedia(source,format,target,new AbortController().signal,s=>reports.push(s));
     const encodeMs=Math.round(performance.now()-start);
     let width,height,frames,durationMs;
     if(format==='gif'){const t=window.gifQA.gifTimeline(new Uint8Array(await out.blob.arrayBuffer()));({width,height}=t);frames=t.frames.length;durationMs=t.duration}
     else if(format==='webp'){
      const d=new ImageDecoder({data:await out.blob.arrayBuffer(),type:'image/webp'});
      try{await d.tracks.ready;frames=d.tracks.selectedTrack.frameCount;durationMs=0;for(let i=0;i<frames;i++){const {image}=await d.decode({frameIndex:i});width=image.displayWidth;height=image.displayHeight;durationMs+=(image.duration||0)/1000;image.close()}}finally{d.close()}
     }else{
      const video=document.createElement('video'),objectUrl=URL.createObjectURL(out.blob);
      try{await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(Error('MP4 decode failed'));video.src=objectUrl});width=video.videoWidth;height=video.videoHeight;durationMs=video.duration*1000}finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(objectUrl)}
     }
     // Read actual output bytes back for independent native ffprobe validation.
     return {size:out.blob.size,met:out.met,width,height,frames,durationMs,encodeMs,attempts:out.attempts,encodingReports:reports.filter(s=>/正在嘗試第|正在產生 GIF|正在壓縮 GIF：第/.test(s)).length,bytes:Array.from(new Uint8Array(await out.blob.arrayBuffer()))};
    },{format,target});
   }finally{clearInterval(timer);peak=Math.max(peak,await browserRss())}
   const {bytes,...metrics}=result;
   const output=join(dir,c.id+'.'+format);
   const {writeFile}=await import('node:fs/promises');await writeFile(output,Buffer.from(bytes));
   const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',output],{encoding:'utf8',maxBuffer:4*1024*1024}));
   const video=probe.streams.find(s=>s.codec_type==='video');
   const audio=probe.streams.some(s=>s.codec_type==='audio');
   assert.equal(metrics.width,c.width);assert.equal(metrics.height,c.height);assert.ok(metrics.size>0);assert.equal(metrics.met,metrics.size<=target);
   assert.ok(Math.abs(metrics.durationMs-c.seconds*1000)<=Math.max(120,1000/c.fps),'duration '+JSON.stringify(metrics));
   if(format==='mp4'){assert.equal(Number(video.nb_read_frames),c.fps*c.seconds);assert.equal(audio,true)}
   else if(format==='webp'){assert.equal(metrics.frames,c.fps*c.seconds)}
   // GIF may coalesce identical frames while preserving timing.
   if(format==='gif')assert.ok(metrics.frames>0);
   console.log('Video stress '+JSON.stringify({case:c.id,format,sourceBytes:data.length,target,...metrics,nativeFrames:video?.nb_read_frames,audio,browserRssBefore:base,browserRssPeak:peak}));
   await rm(output,{force:true});
  }
  await page.evaluate(()=>{delete window.stressSource});
 }
 await page.evaluate(()=>window.qa.stopEngine());
 console.log('Video stress completed: sequential jobs, dimensions, duration, target truthfulness, MP4 audio and frame count.');
}finally{await browser?.close();server.kill('SIGTERM');await rm(dir,{recursive:true,force:true})}
