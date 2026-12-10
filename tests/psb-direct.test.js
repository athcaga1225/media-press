import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const html=fs.readFileSync(new URL('../public/psd-lab-v112.html',import.meta.url),'utf8');
const code=html.split('<script>')[1].split('</script>')[0].split('let batchActive=false,batchCancelled=false;')[0];
const ctx=vm.createContext({Blob,Response,CompressionStream,DecompressionStream,ReadableStream,TextEncoder,TextDecoder,Uint8Array,DataView,ArrayBuffer,crypto:webcrypto,navigator:{storage:{estimate:async()=>({quota:1e9,usage:0})}},setTimeout,console});
vm.runInContext(code+'\nlet batchActive=false,batchCancelled=false;globalThis.api={analyze,directPSB,scanLarge,cachedSource,decode,zipRows,be,cat,ascii,dv,processPSD,cancel:()=>{batchCancelled=true},reset:()=>{batchCancelled=false}};',ctx);
const {analyze,directPSB,scanLarge,cachedSource,decode,be,cat,ascii,dv}=ctx.api;
function disk(){const files=new Map();let peak=0,created=0;const dir={async getFileHandle(name,opts={}){if(!files.has(name)){assert.ok(opts.create);files.set(name,new Uint8Array());created++}return {async getFile(){return new Blob([files.get(name)])},async createWritable(){let pos=0;return {async write(arg){const a=arg.type==='write'?arg.data:arg;if(arg.type==='write')pos=arg.position;let old=files.get(name),n=new Uint8Array(Math.max(old.length,pos+a.length));n.set(old);n.set(a,pos);pos+=a.length;files.set(name,n);peak=Math.max(peak,[...files.values()].reduce((s,x)=>s+x.length,0))},async seek(p){pos=p},async close(){},async abort(){}}}}},async removeEntry(n){files.delete(n)}};return {getDirectoryHandle:async()=>dir,files,get peak(){return peak},get created(){return created}}}
function fixture({psb=true,rle=false,mask=false}={}){
 const ls=psb?8:4,w=8,h=8,raw=Uint8Array.from({length:w*h},(_,i)=>i),maskRaw=new Uint8Array(w*h).fill(128);
 const plane=a=>rle?cat(be(1,2),...Array.from({length:h},()=>be(w+1,ls/2)),...Array.from({length:h},(_,y)=>cat(Uint8Array.of(w-1),a.slice(y*w,(y+1)*w)))):cat(be(0,2),a);
 const planes=[plane(raw),plane(raw),plane(raw),...(mask?[plane(maskRaw)]:[])];
 const bounds=cat(be(0),be(0),be(h),be(w));const maskData=mask?cat(bounds,Uint8Array.of(0,0,0,0)):new Uint8Array();
 const extra=cat(be(maskData.length),maskData,be(0),Uint8Array.of(1,76,0,0));
 const record=cat(bounds,be(planes.length,2),...planes.flatMap((a,i)=>[be(i===3?-2:i,2),be(a.length,ls)]),ascii('8BIMnorm'),Uint8Array.of(255,0,0,0),be(extra.length),extra);
 let li=cat(be(1,2),record,...planes);if(li.length%2)li=cat(li,Uint8Array.of(0));
 const res=cat(ascii('8BIM'),be(1005,2),be(0,2),be(16),be(72*65536),be(1,2),be(1,2),be(72*65536),be(1,2),be(1,2));
 const header=cat(ascii('8BPS'),be(psb?2:1,2),new Uint8Array(6),be(3,2),be(h),be(w),be(8,2),be(3,2),be(0),be(res.length),res);
 const global=psb?cat(be(13),new Uint8Array(13)):be(0);const section=cat(be(li.length,ls),li,global);
 const merged=rle?cat(be(1,2),...Array.from({length:3*h},()=>be(w+1,ls/2)),...Array.from({length:3*h},(_,y)=>cat(Uint8Array.of(w-1),raw.slice(y%h*w,(y%h+1)*w)))):cat(be(0,2),raw,raw,raw);
 return new Blob([header,be(section.length,ls),section,merged]);
}
for(const rle of [false,true])test('direct PSB '+(rle?'RLE':'RAW')+' input, ZIP output, mask and single file',async()=>{
 const input=fixture({rle,mask:true}),m=await analyze(input),d=disk(),out=await directPSB(input,m,{width:4,height:4},d,()=>{},150);
 assert.equal(out.count,4);assert.equal(out.total,0);assert.equal(d.created,1);assert.equal(d.peak,out.result.size);
 const v=await analyze(out.result),s=await scanLarge(cachedSource(out.result),v);assert.equal(v.width,4);assert.equal(v.height,4);assert.equal(v.dpiX,150);assert.equal(v.count,1);
 const expected=[5,7,9,11,21,23,25,27,37,39,41,43,53,55,57,59];
 for(const c of s.records[0].cs){const a=new Uint8Array(await out.result.slice(c.offset,c.offset+c.bytes).arrayBuffer());assert.equal(dv(a).getUint16(0),2);assert.deepEqual([...await decode(a,4,4)],c.id===-2?Array(16).fill(128):expected)}
 const merged=new Uint8Array(await out.result.slice(s.maskEnd).arrayBuffer());assert.equal(dv(merged).getUint16(0),2);assert.deepEqual([...await decode(merged,4,4,3)],[...expected,...expected,...expected]);
 await out.cleanup();assert.equal(d.files.size,0);
});
test('cancel removes output',async()=>{const input=fixture(),m=await analyze(input),d=disk();try{await assert.rejects(directPSB(input,m,{width:4,height:4},d,()=>{ctx.api.cancel()},72),/取消/);assert.equal(d.files.size,0)}finally{ctx.api.reset()}});
test('small PSD regression',async()=>{const input=fixture({psb:false}),out=await ctx.api.processPSD(input,.5,72);assert.equal(out.width,4);assert.equal(out.height,4);assert.equal(out.stats.channels,3)});
