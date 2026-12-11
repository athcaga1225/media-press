import test from 'node:test';
import assert from 'node:assert/strict';
import { searchQuality, targetBytes, formatBytes, boundedCandidateCache, mp4Rates } from '../src/search.js';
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
