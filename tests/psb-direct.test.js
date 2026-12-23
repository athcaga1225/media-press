import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {deflateSync} from 'node:zlib';
const html=fs.readFileSync(new URL('./fixtures/psd-lab-v122.html',import.meta.url),'utf8');
const code=html.split('<script>')[1].split('</script>')[0].split('let batchActive=false,batchCancelled=false;')[0];
const ctx=vm.createContext({Blob,Response,CompressionStream,DecompressionStream,ReadableStream,TextEncoder,TextDecoder,Uint8Array,DataView,ArrayBuffer,crypto:webcrypto,navigator:{storage:{estimate:async()=>({quota:1e9,usage:0})}},setTimeout,console});
vm.runInContext(code+'\nlet batchActive=false,batchCancelled=false;globalThis.api={analyze,directPSB,scanLarge,cachedSource,decode,zipRows,streamPlane,resize,packRow,estimatePSBSize,inspectLabStorage,acquireOutputLease,deleteIdleOutput,be,cat,ascii,dv,processPSD,cancel:()=>{batchCancelled=true},reset:()=>{batchCancelled=false}};',ctx);
const {analyze,directPSB,scanLarge,cachedSource,decode,be,cat,ascii,dv}=ctx.api;
function disk(){const files=new Map();let peak=0,created=0;const dir={async getFileHandle(name,opts={}){if(!files.has(name)){assert.ok(opts.create);files.set(name,new Uint8Array());created++}return {async getFile(){return new Blob([files.get(name)])},async createWritable(){let pos=0;return {async write(arg){const a=arg.type==='write'?arg.data:arg;if(arg.type==='write')pos=arg.position;let old=files.get(name),n=new Uint8Array(Math.max(old.length,pos+a.length));n.set(old);n.set(a,pos);pos+=a.length;files.set(name,n);peak=Math.max(peak,[...files.values()].reduce((s,x)=>s+x.length,0))},async seek(p){pos=p},async close(){},async abort(){}}}}},async removeEntry(n){files.delete(n)}};return {getDirectoryHandle:async()=>dir,files,get peak(){return peak},get created(){return created}}}
function fixture({psb=true,rle=false,zip=false,mask=false,extraTags=[],globalTags=[],w=8,h=8}={}){
 const ls=psb?8:4,raw=Uint8Array.from({length:w*h},(_,i)=>i),maskRaw=new Uint8Array(w*h).fill(128);
 const plane=a=>zip?cat(be(2,2),deflateSync(a)):rle?cat(be(1,2),...Array.from({length:h},()=>be(w+1,ls/2)),...Array.from({length:h},(_,y)=>cat(Uint8Array.of(w-1),a.slice(y*w,(y+1)*w)))):cat(be(0,2),a);
 const planes=[plane(raw),plane(raw),plane(raw),...(mask?[plane(maskRaw)]:[])];
 const bounds=cat(be(0),be(0),be(h),be(w));const maskData=mask?cat(bounds,Uint8Array.of(0,0,0,0)):new Uint8Array();
 const extra=cat(be(maskData.length),maskData,be(0),Uint8Array.of(1,76,0,0),...extraTags);
 const record=cat(bounds,be(planes.length,2),...planes.flatMap((a,i)=>[be(i===3?-2:i,2),be(a.length,ls)]),ascii('8BIMnorm'),Uint8Array.of(255,0,0,0),be(extra.length),extra);
 let li=cat(be(1,2),record,...planes);if(li.length%2)li=cat(li,Uint8Array.of(0));
 const res=cat(ascii('8BIM'),be(1005,2),be(0,2),be(16),be(72*65536),be(1,2),be(1,2),be(72*65536),be(1,2),be(1,2));
 const header=cat(ascii('8BPS'),be(psb?2:1,2),new Uint8Array(6),be(3,2),be(h),be(w),be(8,2),be(3,2),be(0),be(res.length),res);
 const global=psb?cat(be(13),new Uint8Array(13)):be(0);const section=cat(be(li.length,ls),li,global,...globalTags);
 const merged=rle?cat(be(1,2),...Array.from({length:3*h},()=>be(w+1,ls/2)),...Array.from({length:3*h},(_,y)=>cat(Uint8Array.of(w-1),raw.slice(y%h*w,(y%h+1)*w)))):cat(be(0,2),raw,raw,raw);
 return new Blob([header,be(section.length,ls),section,merged]);
}
for(const rle of [false,true])test('direct PSB '+(rle?'RLE':'RAW')+' input, ZIP output, mask and single file',async()=>{
 const input=fixture({rle,mask:true}),m=await analyze(input),d=disk(),out=await directPSB(input,m,{width:4,height:4},d,()=>{},150);
 assert.equal(out.audit.channels,4);assert.equal(out.audit.layers,1);assert.equal(out.storage.rawSpoolBytes,0);assert.equal(out.storage.outputBytes,out.result.size);assert.equal(out.count,4);assert.equal(out.total,0);assert.equal(d.created,1);assert.equal(d.peak,out.result.size);
 const v=await analyze(out.result),s=await scanLarge(cachedSource(out.result),v);assert.equal(v.width,4);assert.equal(v.height,4);assert.equal(v.dpiX,150);assert.equal(v.count,1);
 const expected=[5,7,9,11,21,23,25,27,37,39,41,43,53,55,57,59];
 for(const c of s.records[0].cs){const a=new Uint8Array(await out.result.slice(c.offset,c.offset+c.bytes).arrayBuffer());assert.equal(dv(a).getUint16(0),2);assert.deepEqual([...await decode(a,4,4)],c.id===-2?Array(16).fill(128):expected)}
 const merged=new Uint8Array(await out.result.slice(s.maskEnd).arrayBuffer());assert.equal(dv(merged).getUint16(0),1);assert.deepEqual([...await decode(merged,4,4,3,4)],[...expected,...expected,...expected]);
 await out.cleanup();assert.equal(d.files.size,0);
});
test('cancel removes output',async()=>{const input=fixture(),m=await analyze(input),d=disk();try{await assert.rejects(directPSB(input,m,{width:4,height:4},d,()=>{ctx.api.cancel()},72),/取消/);assert.equal(d.files.size,0)}finally{ctx.api.reset()}});
test('small PSD regression',async()=>{const input=fixture({psb:false}),out=await ctx.api.processPSD(input,.5,72);assert.equal(out.width,4);assert.equal(out.height,4);assert.equal(out.stats.channels,3)});

test('embedded PSB deep resize and linked record lengths',async()=>{
 const child=fixture({rle:true}),childBytes=new Uint8Array(await child.arrayBuffer()),id=ascii('fixture-id');
 const f64=n=>{const a=new Uint8Array(8);dv(a).setFloat64(0,n);return a};
 const pair=(k,n)=>cat(ascii(k),f64(n));
 const bounds=cat(pair('Top doub',0),pair('Leftdoub',0),pair('Btomdoub',8),pair('Rghtdoub',8));
 const points=[0,0,8,0,8,8,0,8];
 const legacy=cat(ascii('plcL'),be(3),Uint8Array.of(id.length),id,new Uint8Array(16),...points.map(f64),bounds);
 const modern=cat(Uint8Array.from([...id].flatMap(c=>[0,c])),...['TrnfVlLs','nonAffineTransformVlLs'].map(k=>cat(ascii(k),be(8),...points.map(n=>cat(ascii('doub'),f64(n))))),bounds,pair('Wdthdoub',8),pair('Hghtdoub',8));
 const tag=(k,a,ls=4)=>cat(ascii('8BIM'+k),be(a.length,ls),a,new Uint8Array((ls===8?4:2)-(a.length%(ls===8?4:2))=== (ls===8?4:2)?0:(ls===8?4:2)-a.length%(ls===8?4:2)));
 const rec=cat(ascii('liFD'),be(1),Uint8Array.of(id.length),id,be(0),ascii('8BPB'),be(0),be(childBytes.length,8),Uint8Array.of(0),childBytes);
 const linked=cat(be(rec.length,8),rec,new Uint8Array((4-rec.length%4)%4));
 const parent=fixture({extraTags:[tag('PlLd',legacy),tag('SoLd',modern)],globalTags:[tag('lnk2',linked,8)]});
 const m=await analyze(parent);assert.equal(m.embedded.length,1);assert.equal(m.embedded[0].width,8);
 const preservedDisk=disk(),preserved=await directPSB(parent,m,{width:4,height:4},preservedDisk,()=>{},150);
 assert.equal(preserved.assets,0);assert.equal(preserved.retained,1);assert.equal(preserved.audit.embedded,1);assert.equal(preserved.audit.dpi,150);assert.equal(preservedDisk.created,1);
 const pv=await analyze(preserved.result),ps=await scanLarge(cachedSource(preserved.result),pv),os=await scanLarge(cachedSource(parent),m);
 assert.deepEqual(new Uint8Array(await preserved.result.slice(ps.layerEnd,ps.maskEnd).arrayBuffer()),new Uint8Array(await parent.slice(os.layerEnd,os.maskEnd).arrayBuffer()));
 assert.equal(pv.embedded[0].width,8);assert.equal(pv.embedded[0].height,8);await preserved.cleanup();assert.equal(preservedDisk.files.size,0);
 const d=disk(),out=await directPSB(parent,m,{width:4,height:4},d,()=>{},72,0,{preserveAssets:false});
 assert.equal(out.assets+out.retained,1);assert.equal(d.created,2);assert.equal(d.files.size,1);
 const v=await analyze(out.result);assert.equal(v.embedded[0].width,out.assets?4:8);assert.equal(v.embedded[0].height,out.assets?4:8);
 const item=v.embedded[0],cm=await analyze(out.result.slice(item.offset,item.offset+item.size));assert.equal(cm.count,1);assert.equal(cm.width,out.assets?4:8);assert.equal(out.assetChanges.length,out.assets);
 await out.cleanup();assert.equal(d.files.size,0);
});

test('ZIP composite output can be resized again without whole-image decoding',async()=>{
 const d=disk(),input=fixture({rle:true,mask:true}),first=await directPSB(input,await analyze(input),{width:4,height:4},d,()=>{},72,0,{zipComposite:true});
 const second=await directPSB(first.result,await analyze(first.result),{width:2,height:2},d,()=>{},72);
 const s=await scanLarge(cachedSource(second.result),await analyze(second.result)),a=new Uint8Array(await second.result.slice(s.maskEnd).arrayBuffer());
 assert.deepEqual([...await decode(a,2,2,3,4)],[14,18,46,50,14,18,46,50,14,18,46,50]);
 await second.cleanup();await first.cleanup();assert.equal(d.files.size,0)
});

test('V11.3 compression batches thousands of rows into bounded writes',async()=>{
 const chunks=[],rows=4096,w=1024;
 const stats=await ctx.api.zipRows(async push=>{for(let i=0;i<rows;i++)await push(new Uint8Array(w).fill(i%256))},async a=>chunks.push(a.slice()));
 assert.equal(stats.writes,4);const a=await decode(cat(be(2,2),...chunks),w,rows);assert.equal(a.length,w*rows);for(let i=0;i<rows;i++)assert.equal(a[i*w],i%256);
});
test('V11.3 fast and general scaling match reference area resampling',async()=>{
 for(const [w,h,nw,nh] of [[8,8,4,4],[9,7,5,4],[7,9,3,5],[8,8,8,8],[8,7,4,4],[19,23,7,11]]){
 const raw=Uint8Array.from({length:w*h},(_,i)=>(i*73+11)%256),out=[];
 await ctx.api.streamPlane(new Blob([be(0,2),raw]),w,h,nw,nh,4,async a=>out.push(a.slice()));
 const actual=cat(...out),expected=ctx.api.resize(raw,w,h,nw,nh);
 assert.equal(actual.length,expected.length);for(let i=0;i<actual.length;i++)assert.ok(Math.abs(actual[i]-expected[i])<=1,'pixel '+i);
 }
});

test('PackBits row encoding round-trips literal boundaries and repeated runs',async()=>{
 for(const raw of [Uint8Array.of(7),new Uint8Array(129).fill(9),Uint8Array.from({length:513},(_,i)=>i%251),Uint8Array.from({length:1000},(_,i)=>i%131<120?3:i%256)]){
 const p=ctx.api.packRow(raw),a=cat(be(1,2),be(p.length,4),p);assert.deepEqual([...await decode(a,raw.length,1,1,4)],[...raw]);
 }
});

test('P1 estimate preserves fixed overhead, decreases with scale, and exposes non-guaranteed range',async()=>{
 const f=fixture({rle:true,mask:true}),m=await analyze(f),s=await scanLarge(cachedSource(f),m);
 const a=ctx.api.estimatePSBSize(s,m,{width:8,height:8}),b=ctx.api.estimatePSBSize(s,m,{width:4,height:4});
 assert.ok(a.mid>b.mid);assert.equal(b.raw,16*7);assert.ok(b.low<=b.mid&&b.mid<=b.high&&b.high<=b.upper);assert.ok(b.low>=b.fixed);
});
test('P1 storage listing excludes other files and directories',async()=>{
 const h={kind:'file',getFile:async()=>({size:123,lastModified:456})},dir={async *entries(){yield ['direct-0123-abcd.psb',h];yield ['unrelated.psb',h];yield ['direct-1234.psb',{kind:'directory'}]}};
 const a=await ctx.api.inspectLabStorage({getDirectoryHandle:async()=>dir});assert.equal(a.entries.length,1);assert.equal(a.bytes,123);
});

test('P1 active output cannot be deleted across tabs, released output can',async()=>{
 const held=new Set(),locks={async request(name,opts,fn){if(held.has(name))return fn(null);held.add(name);try{return await fn({name})}finally{held.delete(name)}}};
 const name='direct-locked-0123-abcd.psb',removed=[],dir={removeEntry:async n=>removed.push(n)};
 const release=await ctx.api.acquireOutputLease(name,locks);assert.equal(typeof release,'function');
 await assert.rejects(ctx.api.deleteIdleOutput(dir,name,locks),/其他分頁/);assert.equal(removed.length,0);
 await release();await ctx.api.deleteIdleOutput(dir,name,locks);assert.deepEqual(removed,[name]);
 await assert.rejects(ctx.api.deleteIdleOutput(dir,name,{}),/安全鎖/);
});

test('P1 legacy outputs cannot be deleted via cross-tab manager',async()=>{
 let called=false;await assert.rejects(ctx.api.deleteIdleOutput({removeEntry:async()=>{called=true}},'direct-0123-abcd.psb',{}),/舊版/);assert.equal(called,false);
});
test('P1 reusable RLE scratch produces same encoded bytes',()=>{
 const a=Uint8Array.from({length:1000},(_,i)=>i%17<8?55:i%256),scratch=new Uint8Array(1100);assert.deepEqual([...ctx.api.packRow(a,scratch)],[...ctx.api.packRow(a)]);
});

test('production PSD/PSB module preserves source and emits readable resized files',async()=>{
 const prod=await import('../src/psd-engine.js');
 const psb=fixture({rle:true,mask:true}),m=await prod.analyze(psb),d=disk();
 const out=await prod.directPSB(psb,m,{width:4,height:4},d,()=>{},150,0,{preserveAssets:true});
 assert.equal(out.audit.width,4);assert.equal(out.audit.dpi,150);assert.equal(out.count,4);assert.equal(out.assets,0);assert.equal((await prod.analyze(psb)).width,8);await out.cleanup();
 const psd=fixture({psb:false}),small=await prod.processPSD(psd,.5,300);assert.equal((await prod.analyze(small.blob)).dpiX,300);assert.equal(small.width,4);
});
test('production panel IDs are unique and controller uses existing tab switcher',()=>{
 const read=p=>fs.readFileSync(new URL(p,import.meta.url),'utf8'),h=read('../index.html'),ui=read('../src/psd-ui.js'),main=read('../src/main.js');
 const ids=[...h.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
 for(const m of ui.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),m[1]);
 assert.ok(h.includes('id="psd-panel" class="psd-panel" hidden'));assert.ok(main.includes('psdBusy()'));assert.ok(!ui.includes("location.href='../'"));
});

 test('production progress remains bounded and nondecreasing on a layered PSB',async()=>{const prod=await import('../src/psd-engine.js'),f=fixture({rle:true,mask:true}),m=await prod.analyze(f),d=disk(),p=[];const r=await prod.directPSB(f,m,{width:4,height:4},d,(_,n)=>p.push(n),150,0,{preserveAssets:true});assert.equal(p.at(-1),100);assert.ok(p.every((n,i)=>n>=0&&n<=100&&(!i||n>=p[i-1]-1e-8)));await r.cleanup()});

test('production PSD queue uses reusable rows and multiple file input',()=>{const read=p=>fs.readFileSync(new URL(p,import.meta.url),'utf8'),h=read('../index.html'),ui=read('../src/psd-ui.js');assert.match(h,/id="psd-file"[^>]*multiple/);assert.match(h,/id="psd-row-template"/);const parts=[...h.matchAll(/data-part="([^"]+)"/g)].map(m=>m[1]);for(const m of ui.matchAll(/(?:\.n|\bn)\('([^']+)'\)/g))assert.ok(parts.includes(m[1]),m[1]);assert.match(ui,/await run\(i,t,d\)/);assert.match(ui,/stopBatch=true/)});

test('production artboard coordinates scale in PSD and PSB while preserving non-coordinate metadata',async()=>{
 const prod=await import('../src/psd-engine.js');
 const id=k=>cat(be(k.length===4?0:k.length),ascii(k)),f64=n=>{let a=new Uint8Array(8);dv(a).setFloat64(0,n);return a},field=(k,t,v)=>cat(id(k),ascii(t),v),obj=(c,fields)=>cat(be(0),id(c),be(fields.length),...fields),desc=(c,fields)=>cat(be(16),obj(c,fields));
 const coords=[['Top ',-4],['Left',2],['Btom',4],['Rght',10]],rect=obj('classFloatRect',coords.map(([k,v])=>field(k,'doub',f64(v)))),art=desc('artboard',[field('artboardRect','Objc',rect),field('artboardBackgroundType','long',be(1))]),doc=desc('null',[field('Cnt ','long',be(1)),field('origin','Objc',obj('Pnt ',[field('Hrzn','doub',f64(2)),field('Vrtc','doub',f64(-4))]))]);
 const expected=prod.patchArtboard(art.slice(),.5),expectedDoc=prod.patchArtboard(doc.slice(),.5,true);
 const pos=(a,k)=>Buffer.from(a).indexOf(Buffer.from(k+'doub'))+8;
 for(const [k,v] of coords)assert.equal(dv(expected).getFloat64(pos(expected,k)),v*.5);
 assert.equal(dv(expectedDoc).getFloat64(pos(expectedDoc,'Hrzn')),1);assert.equal(dv(expectedDoc).getFloat64(pos(expectedDoc,'Vrtc')),-2);
 assert.throws(()=>prod.patchArtboard(art.slice(0,20),.5),/Artboard/);
 const tag=(k,a,pad)=>cat(ascii('8BIM'+k),be(a.length),a,new Uint8Array((pad-a.length%pad)%pad));
 for(const psb of [false,true]){const f=fixture({psb,extraTags:[tag('artb',art,2)],globalTags:[tag('artd',doc,4)]}),m=await prod.analyze(f),d=disk(),out=psb?await prod.directPSB(f,m,{width:4,height:4},d,()=>{},72,0,{preserveAssets:true}):await prod.processPSD(f,.5,72),blob=out.result||out.blob,bytes=Buffer.from(await blob.arrayBuffer());assert.ok(bytes.includes(Buffer.from(expected)));assert.ok(bytes.includes(Buffer.from(expectedDoc)));assert.equal((await prod.analyze(blob)).width,4);await out.cleanup?.()}
});

 
// These tests exercise the production engine, not the experimental HTML engine.
async function withStorageEstimate(estimate, fn){
 const prior=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{storage:{estimate:async()=>estimate}}});
 try{return await fn()}finally{if(prior)Object.defineProperty(globalThis,'navigator',prior);else delete globalThis.navigator}
}
function failingDisk(failAt,capacity=Infinity){
 const base=disk();let aborted=0,writes=0;
 return {...base,get aborted(){return aborted},get writes(){return writes},async getDirectoryHandle(){
  const dir=await base.getDirectoryHandle();
  return {...dir,async getFileHandle(name,opts){
   const h=await dir.getFileHandle(name,opts);
   return {...h,async createWritable(){
    const w=await h.createWritable();let position=0;
    const fail=()=>{throw new DOMException('Simulated storage limit','QuotaExceededError')};
    return {...w,async write(arg){writes++;if(failAt==='write'&&writes===2)fail();const a=arg.type==='write'?arg.data:arg;if(arg.type==='write')position=arg.position;const next=position+a.length,other=[...base.files].filter(([k])=>k!==name).reduce((sum,[,v])=>sum+v.length,0);if(other+Math.max(next,base.files.get(name).length)>capacity)fail();await w.write(arg);position=next},async close(){if(failAt==='close')fail();return w.close()},async seek(p){await w.seek(p);position=p},async abort(){aborted++;return w.abort()}}
   }}
  }}
 }}
}
test('production PSB rejects insufficient reported quota before creating an output',async()=>{
 const prod=await import('../src/psd-engine.js'),f=fixture(),m=await prod.analyze(f),d=disk();
 await withStorageEstimate({quota:1000,usage:1000},async()=>{
  await assert.rejects(prod.directPSB(f,m,{width:4,height:4},d,()=>{},72),/配額不足/);
 });
 assert.equal(d.created,0);assert.equal(d.files.size,0);assert.equal((await prod.analyze(f)).width,8);
});
for(const failAt of ['write','close'])test('production PSB '+failAt+' quota failure aborts partial output and retains previous file',async()=>{
 const prod=await import('../src/psd-engine.js'),f=fixture({rle:true,mask:true}),m=await prod.analyze(f),d=failingDisk(failAt);
 const previous=Uint8Array.of(1,2,3);d.files.set('previous.psb',previous);
 await withStorageEstimate({quota:1e9,usage:3},async()=>{
  await assert.rejects(prod.directPSB(f,m,{width:4,height:4},d,()=>{},72),e=>/暫存空間不足.*QuotaExceededError/.test(e.message)&&e.cause?.name==='QuotaExceededError');
 });
 assert.ok(d.writes>=2);assert.equal(d.aborted,1);assert.equal(d.files.size,1);assert.deepEqual(d.files.get('previous.psb'),previous);assert.equal((await prod.analyze(f)).width,8);
});
test('production PSB cancellation after output creation removes only its own output',async()=>{
 const prod=await import('../src/psd-engine.js'),f=fixture(),m=await prod.analyze(f),d=disk(),previous=Uint8Array.of(9);
 d.files.set('previous.psb',previous);prod.beginPSB();
 try{await withStorageEstimate({quota:1e9,usage:1},async()=>{
  await assert.rejects(prod.directPSB(f,m,{width:4,height:4},d,(_,p)=>{if(p>0)prod.cancelPSB()},72),/取消/);
 })}finally{prod.endPSB()}
 assert.equal(d.created,1);assert.equal(d.files.size,1);assert.deepEqual(d.files.get('previous.psb'),previous);
});
test('production PSB accepts the reported preflight minimum and cleans up on explicit removal',async()=>{
 const prod=await import('../src/psd-engine.js'),f=fixture(),m=await prod.analyze(f),d=disk(),s=await prod.scanLarge(prod.cachedSource(f),m),target={width:4,height:4},est=prod.estimatePSBSize(s,m,target);
 const minimum=est.fixed+Math.min(1024*1024,est.raw);
 await withStorageEstimate({quota:minimum,usage:0},async()=>{
  const out=await prod.directPSB(f,m,target,d,()=>{},72);
  assert.equal(d.files.size,1);assert.equal(out.audit.width,4);assert.equal(out.storage.rawSpoolBytes,0);
  await out.cleanup();assert.equal(d.files.size,0);
 });
});

test('production PSB writes successfully with a simulated disk cap equal to the final output',async()=>{
 const prod=await import('../src/psd-engine.js'),f=fixture({rle:true,mask:true}),m=await prod.analyze(f),t={width:4,height:4};
 const reference=await prod.directPSB(f,m,t,disk(),()=>{},72);const capacity=reference.result.size;await reference.cleanup();
 const d=failingDisk(null,capacity);const out=await prod.directPSB(f,m,t,d,()=>{},72);assert.equal(out.result.size,capacity);assert.equal(d.files.size,1);await out.cleanup();assert.equal(d.files.size,0);
 const insufficient=failingDisk(null,capacity-1);await assert.rejects(prod.directPSB(f,m,t,insufficient,()=>{},72),/QuotaExceededError/);assert.equal(insufficient.files.size,0);
});

test('production PSB exposes partial-output cleanup failure without hiding quota error',async()=>{
 const prod=await import('../src/psd-engine.js'),f=fixture(),m=await prod.analyze(f),d=failingDisk('write');
 const previous=Uint8Array.of(1,2,3);d.files.set('previous.psb',previous);
 const broken={...d,async getDirectoryHandle(){const dir=await d.getDirectoryHandle();return {...dir,async removeEntry(name){if(name.startsWith('direct-locked-'))throw new DOMException('Injected removal failure','NotAllowedError');return dir.removeEntry(name)}}}};
 await withStorageEstimate({quota:1e9,usage:3},async()=>{
  await assert.rejects(prod.directPSB(f,m,{width:4,height:4},broken,()=>{},72),e=>/QuotaExceededError/.test(e.message)&&/暫存清理未完成/.test(e.message)&&e.cause?.name==='QuotaExceededError');
 });
 assert.equal(d.aborted,1);assert.deepEqual(d.files.get('previous.psb'),previous);
});


// A real production batch must yield to events without waiting on zero-delay
// timers. Throw on those timers to deterministically simulate a blocked
// background timer path, and compare the complete output with a no-yield run.
test('tall ZIP PSB batch avoids timer throttling and preserves exact output bytes',async()=>{
 const prod=await import('../src/psd-engine.js'),f=fixture({zip:true,mask:true,w:32,h:2048}),m=await prod.analyze(f),t={width:16,height:1024},d=disk();
 const reference=await prod.directPSB(f,m,t,d,()=>{},72);
 const expected=Buffer.from(await reference.result.arrayBuffer());await reference.cleanup();
 const original=globalThis.setTimeout;
 let calls=0;
 globalThis.setTimeout=(fn,delay,...args)=>{if(delay===0){calls++;throw Error('Zero-delay timer is throttled')}return original(fn,delay,...args)};
 prod.beginPSB();
 try{
  const actual=await prod.directPSB(f,m,t,d,()=>{},72);
  assert.equal(calls,0);assert.deepEqual(Buffer.from(await actual.result.arrayBuffer()),expected);
  assert.equal(actual.audit.channels,4);await actual.cleanup();assert.equal(d.files.size,0);
 }finally{prod.endPSB();globalThis.setTimeout=original}
});

test('tall ZIP PSB batch can cancel via a posted event and cleans up partial output',async()=>{
 const prod=await import('../src/psd-engine.js'),f=fixture({zip:true,mask:true,w:32,h:2048}),m=await prod.analyze(f),d=disk();
 const previous=Uint8Array.of(9);d.files.set('previous.psb',previous);
 const event=new MessageChannel();let posted=false,delivered=false;
 event.port1.onmessage=()=>{delivered=true;prod.cancelPSB()};
 prod.beginPSB();
 try{
  await assert.rejects(prod.directPSB(f,m,{width:16,height:1024},d,(_,p)=>{
   if(!posted&&p>0){posted=true;event.port2.postMessage(null)}
  },72),/取消/);
  assert.ok(posted&&delivered);assert.equal(d.files.size,1);assert.deepEqual(d.files.get('previous.psb'),previous);
 }finally{prod.endPSB();event.port1.close();event.port2.close()}
});

test('parallel channels produce the same bytes as sequential processing',async()=>{
 const prod=await import('../src/psd-engine.js');
 for(const options of [{rle:true,mask:true,w:40,h:40},{zip:true,mask:true,w:40,h:40}]){
  const f=fixture(options),m=await prod.analyze(f),target={width:15,height:15},progress=[];
  const run=async pool=>{const d=disk(),r=await prod.directPSB(f,m,target,d,(s,p)=>{if(pool)progress.push(p)},150,0,{pool});return new Uint8Array(await r.result.arrayBuffer())};
  let order=0;
  const pool={async run({offset,bytes,w,h,nw,nh},report){
   const n=order++;await new Promise(r=>setTimeout(r,(4-n%4)*5)); // Later channels finish first.
   if(n===1)return null; // One channel falls back to the caller.
   const chunks=[];await prod.zipRows(push=>prod.streamPlane(f.slice(offset,offset+bytes),w,h,nw,nh,4,push,report),async c=>{chunks.push(c)});return chunks}};
  assert.deepEqual(await run(pool),await run(null));assert.equal(order,4);
  assert.ok(progress.every((p,i)=>p>=0&&p<=100&&(!i||p>=progress[i-1]-1e-9)),'progress must not go backwards');
 }
});
