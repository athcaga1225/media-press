import test from 'node:test';
import assert from 'node:assert/strict';
import { searchQuality, targetBytes, formatBytes, boundedCandidateCache, mp4Rates, useFastVideoWebp, searchVideoWebp } from '../src/search.js';
test('400 KB uses decimal bytes and rejects invalid bounds', () => {
  assert.equal(targetBytes(400, 1000), 400000);
  for (const n of [NaN, Infinity, 0, -1, 100001]) assert.throws(() => targetBytes(n, 1000));
});
test('chooses the highest tested quality below actual byte cap', async () => {
  const result = await searchQuality(async q => ({ size: Math.round(1000 + q * 10000), blob: q }), 4000, .01, 1);
  assert.equal(result.met, true); assert.ok(result.size <= 4000); assert.ok(result.quality > .29);
});
test('impossible cap returns the measured smallest result as unmet', async () => {
  const result = await searchQuality(async q => ({ size: 5000 + q * 1000 }), 4000, 0, 1);
  assert.equal(result.met, false); assert.equal(result.size, 5000);
});
test('already small high-quality encoding is used without unnecessary retries', async () => {
  let calls = 0; const result = await searchQuality(async () => { calls++; return { size: 500 }; }, 1000, 0, 1);
  assert.equal(calls, 1); assert.equal(result.met, true);
});

test('adaptive file sizes use decimal units and trim trailing zeros', () => {
  for (const [bytes,label] of [[0,'0 KB'],[150000,'150 KB'],[999000,'999 KB'],[1000000,'1 MB'],[57450000,'57.45 MB'],[999560000,'999.56 MB'],[1000000000,'1 GB'],[1021130000,'1.02 GB'],[6040560000,'6.04 GB'],[12580320000,'12.58 GB']]) assert.equal(formatBytes(bytes),label);
});

test('bounded discrete cache returns the exact same winning payload and encoder calls as full cache',async()=>{
 for(const target of [0, 100, 500, 999, 2000]){
  for(const noisy of [false,true]){
   const run=async bounded=>{
    const calls=[],cache=new Map();
    const encode=async q=>{calls.push(q);return {size:100+q*9+(noisy?(q%7)*19:0),blob:'payload-'+q}};
    const get=bounded?boundedCandidateCache(encode,target):async q=>{if(!cache.has(q))cache.set(q,encode(q));return cache.get(q)};
    const result=await searchQuality(q=>get(Math.round(q)),target,0,100,20);
    return {result,calls};
   };
   assert.deepEqual(await run(true),await run(false));
  }
 }
});
test('bounded cache drops discarded payloads but remembers their measured sizes',async()=>{
 let calls=0;const get=boundedCandidateCache(async q=>({size:++calls*10,blob:'q'+q}),25);
 await get(0);await get(1);await get(2);await get(3);
 assert.deepEqual(await get(0),{size:10,blob:'q0'});
 assert.deepEqual(await get(1),{size:20,blob:'q1'});
 assert.deepEqual(await get(2),{size:30});assert.equal(calls,4);
});

test('GIF separate bounded searches match shared full cache including lossless endpoint reuse',async()=>{
 for(const target of [0,100,350,900,2000,Infinity]){
  const run=async bounded=>{
   const calls=[],cache=new Map();
   const encode=async(colors,lossy)=>{calls.push([colors,lossy]);return {size:100+colors*3+(200-lossy)*2+(colors%7)*11,blob:colors+'/'+lossy,colors,lossy}};
   const shared=async(c,l)=>{const key=c+'/'+l;if(!cache.has(key))cache.set(key,encode(c,l));return cache.get(key)};
   const lossless=await (bounded?encode:shared)(256,0);
   const byLossiness=bounded?boundedCandidateCache(q=>q===200?lossless:encode(256,200-q),target):q=>shared(256,200-q);
   const byPalette=bounded?boundedCandidateCache(q=>q===256?lossless:encode(q,0),target):q=>shared(q,0);
   const a=await searchQuality(q=>byLossiness(Math.round(q)),target,0,200,8);
   const b=await searchQuality(q=>byPalette(Math.round(q)),target,2,256,8);
   return {a,b,calls};
  };
  assert.deepEqual(await run(true),await run(false));
 }
});

test('MP4 identical bitrate settings are encoded once without changing selected payload',async()=>{
 for(const duration of [1,60,3600])for(const hasAudio of [false,true])for(const target of [1000,50000,1000000]){
  const run=async cached=>{
   let calls=0;
   const encode=async q=>{calls++;const {videoRate,audioRate}=mp4Rates(target,duration,q,hasAudio);return {size:Math.round((videoRate+audioRate)*duration/8)+400,blob:videoRate+'/'+audioRate}};
   const cache=boundedCandidateCache((key,q)=>encode(q),target,key=>key.split('/').map(Number).reduce((a,b)=>a+b,0));
   const result=await searchQuality(q=>{const {videoRate,audioRate}=mp4Rates(target,duration,q,hasAudio);return cached?cache(videoRate+'/'+audioRate,q):encode(q)},target,.03,.94,5);
   return {result,calls};
  };
  const old=await run(false),next=await run(true);assert.deepEqual(next.result,old.result);assert.ok(next.calls<=old.calls);
 }
});
test('MP4 floor bitrate avoids redundant full encodings',async()=>{
 const target=1000,duration=3600;let calls=0;
 const cache=boundedCandidateCache(async key=>{calls++;return {size:500000,blob:key}},target);
 const result=await searchQuality(q=>{const {videoRate,audioRate}=mp4Rates(target,duration,q,false);return cache(videoRate+'/'+audioRate)},target,.03,.94,5);
 assert.equal(calls,1);assert.equal(result.met,false);assert.equal(result.blob,'1000/0');
});

test('fast WebP strategy applies to all specified-size MP4 and MOV conversions',()=>{
 for(const sourceBytes of [136412,400000,1043304,1800000,40000000]){
  for(const target of [1000,400000,1000000,2000000,100000000]){
   for(const ext of ['mp4','mov'])assert.equal(useFastVideoWebp(ext,target),true,ext+' '+sourceBytes+' → '+target);
  }
 }
 for(const ext of ['gif','webp','png','jpg'])assert.equal(useFastVideoWebp(ext,400000),false);
 for(const target of [null,undefined,NaN,Infinity,0,-1])assert.equal(useFastVideoWebp('mp4',target),false);
});
test('fast WebP keeps true lossless when a low-effort or near-cap precise candidate fits',async()=>{
 for(const near of [false,true]){
  const calls=[];
  const r=await searchVideoWebp(async(q,a,effort)=>{calls.push([q,effort]);return {size:near&&effort===1?1500:900,blob:'lossless'}},1000);
  assert.equal(r.met,true);assert.equal(r.lossless,true);assert.equal(r.blob,'lossless');
  assert.deepEqual(calls,near?[[-1,1],[-1,6]]:[[-1,1]]);
 }
});
test('fast WebP fine refinement finds the highest integer quality for monotonic actual sizes',async()=>{
 for(const bias of [-320,-100,0,100,500])for(const cap of [500,1000,1500,5000]){
  const calls=[];
  const actual=q=>300+q*21;
  const r=await searchVideoWebp(async(q,a,effort)=>{
   calls.push([q,effort]);return {size:q<0?cap*9:effort===6?actual(q):Math.max(1,actual(q)+bias),blob:q+'/'+effort};
  },cap);
  const expected=Math.min(100,Math.floor((cap-300)/21));
  assert.equal(r.met,true);assert.equal(r.quality,expected);assert.equal(r.blob,expected+'/6');assert.equal(r.size,actual(expected));
  assert.equal(r.attempts,calls.length);assert.equal(new Set(calls.map(c=>c.join('/'))).size,calls.length);
  assert.ok(!calls.some(([q,effort])=>q<0&&effort===6));
 }
});
test('fast WebP impossible cap returns the smallest measured complete result truthfully',async()=>{
 const calls=[];
 const r=await searchVideoWebp(async(q,a,effort)=>{
  calls.push([q,effort]);return {size:q<0?10000:2000+q*10+(effort===6?0:200),blob:q+'/'+effort};
 },1000);
 assert.equal(r.met,false);assert.equal(r.size,2000);assert.equal(r.blob,'0/6');assert.deepEqual(calls,[[-1,1],[0,2],[0,6],[100,6]]);
});
test('fast WebP preserves a fitting cheap candidate when precise endpoints cannot fit',async()=>{
 const r=await searchVideoWebp(async(q,a,effort)=>({size:q<0?10000:effort===6?2000:500+q*10,blob:q+'/'+effort}),1000);
 assert.equal(r.met,true);assert.ok(r.size<=1000);assert.equal(r.compressionLevel,2);
});

test('experimental WebP effort and early finish preserve measured cap and limit refinement after a fit',async()=>{
 const calls=[];
 const r=await searchVideoWebp(async(q,a,effort)=>{calls.push([q,effort]);return {size:q<0?10000:300+q*10,blob:q+'/'+effort}},1000,{fineEffort:4,quickIterations:4,earlyFill:.94,maxFineAttempts:3});
 assert.equal(r.met,true);assert.ok(r.size<=1000);assert.equal(r.compressionLevel,4);assert.ok(r.size>=940);assert.ok(calls.filter(([q,l])=>q>=0&&l===4).length<=3);
});
test('experimental WebP refinement does not stop before finding a fit',async()=>{
 const r=await searchVideoWebp(async(q,a,effort)=>({size:q<0?10000:effort===4?500+q*20:300+q*5,blob:q+'/'+effort}),1000,{fineEffort:4,quickIterations:4,earlyFill:.94,maxFineAttempts:3});
 assert.equal(r.met,true);assert.equal(r.compressionLevel,4);assert.ok(r.size<=1000);
});

test('manual WebP ceiling skips lossless and returns fitting final encode immediately',async()=>{
 const calls=[];const r=await searchVideoWebp(async(q,a,l)=>{calls.push([q,l]);return {size:800,blob:'ok'}},1000,{fineEffort:4,maxQuality:40});
 assert.deepEqual(calls,[[40,4]]);assert.equal(r.quality,40);assert.equal(r.met,true);
});
test('manual WebP never exceeds requested ceiling even if cap cannot be met',async()=>{
 for(const cap of [500,1000,2000]){const calls=[];const r=await searchVideoWebp(async(q,a,l)=>{calls.push(q);return {size:800+q*30,blob:String(q)}},cap,{fineEffort:4,maxQuality:35});
 assert.ok(calls.every(q=>q>=0&&q<=35));assert.equal(r.met,r.size<=cap);assert.ok(r.quality<=35);}
});
