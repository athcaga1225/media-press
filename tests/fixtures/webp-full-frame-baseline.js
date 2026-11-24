// Previous full-canvas encoder, retained only for repeatable quality comparisons.
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { searchQuality } from '../../src/search.js';
import { muxWebp } from './webp-full-frame-mux.js';
let f;
export function stopEngine() { f?.terminate(); f = null; }
export async function processMedia(file, output, target, signal, report) {
  if(output !== 'webp') throw new Error('Benchmark baseline only supports WebP');
  f = new FFmpeg(); const times=[];
  f.on('log',({message})=>{if(message.includes('showinfo')){const m=message.match(/n:\s*\d+.*?pts_time:([\d.e+-]+).*?s:(\d+)x(\d+)/);if(m)times.push({time:Number(m[1]),width:Number(m[2]),height:Number(m[3])});}});
  const response=await fetch('/engine/ffmpeg-core.wasm.bin',{signal});
  const wasmURL=URL.createObjectURL(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).blob());
  try {await f.load({coreURL:location.origin+'/engine/ffmpeg-core.js',wasmURL});} finally {URL.revokeObjectURL(wasmURL);}
  await f.writeFile('input.mov',new Uint8Array(await file.arrayBuffer()));
  return searchQuality(async quality=>{
    times.length=0;
    const code=await f.exec(['-hide_banner','-y','-i','input.mov','-vf','showinfo','-c:v','libwebp','-quality',String(Math.round(quality)),'-compression_level','4','-fps_mode','passthrough','part-%06d.webp']);
    if(code!==0)throw new Error('Baseline encoding failed');
    const frames=[];for(let i=0;i<times.length;i++)frames.push(await f.readFile(`part-${String(i+1).padStart(6,'0')}.webp`));
    const durations=times.map((t,i)=>Math.round((i+1<times.length?times[i+1].time:t.time+(times.length>1?t.time-times[i-1].time:.1))*1000)-Math.round(t.time*1000));
    const blob=muxWebp(frames,times[0].width,times[0].height,durations);
    for(const entry of await f.listDir('/'))if(/^part-\d+\.webp$/.test(entry.name))await f.deleteFile(entry.name);
    return {blob,size:blob.size};
  },target,1,95,6);
}
