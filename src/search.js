/** Search high quality first. Always measure bytes; never promise an impossible cap. */
export async function searchQuality(encode, target, min, max, iterations = 7) {
  let smallest = null, best = null, attempts = 0;
  const attempt = async q => {
    const result = await encode(q, ++attempts);
    if (!smallest || result.size < smallest.size) smallest = result;
    if (result.size <= target && (!best || q > best.quality)) best = { ...result, quality: q };
    return result;
  };
  const high = await attempt(max);
  if (high.size <= target) return { ...high, met: true, attempts };
  const low = await attempt(min);
  if (low.size > target) return { ...smallest, met: false, attempts };
  let lo = min, hi = max;
  for (let i = 0; i < iterations && hi - lo > 0.005; i++) {
    const q = (lo + hi) / 2;
    const result = await attempt(q);
    if (result.size <= target) lo = q; else hi = q;
  }
  return { ...(best || smallest), met: Boolean(best), attempts };
}
/** Cache discrete encoder sizes, retaining payloads only for the smallest and best fitting candidates.
 * Used by a sequential quality search whose caller consumes only the final winner.
 * A discarded candidate cannot become a winner on a later identical key.
 */
export function boundedCandidateCache(encode, target, rank = key => key) {
  const sizes = new Map();
  let smallest, best;
  return async (key, ...args) => {
    if (sizes.has(key)) {
      if (smallest?.key === key) return smallest.result;
      if (best?.key === key) return best.result;
      return { size: sizes.get(key) };
    }
    const result = await encode(key, ...args);
    sizes.set(key, result.size);
    if (!smallest || result.size < smallest.result.size) smallest = { key, result };
    if (result.size <= target && (!best || rank(key) > rank(best.key))) best = { key, result };
    return result;
  };
}
export function targetBytes(value, unit) {
  const n = Number(value) * Number(unit);
  if (!Number.isFinite(n) || n < 1000 || n > 100000000) throw new Error('目標大小請設定在 1 KB 至 100 MB 之間。');
  return Math.floor(n);
}
export function formatBytes(bytes) {
  const [divisor, unit] = bytes >= 1e9 ? [1e9, 'GB'] : bytes >= 1e6 ? [1e6, 'MB'] : [1e3, 'KB'];
  return `${Number((bytes / divisor).toFixed(2))} ${unit}`;
}

// Actual integer encoder settings, shared by the encoder and its cache key.
export function mp4Rates(target,duration,quality,hasAudio){
  const budget=Math.max(1000,target*8/duration*quality);
  const audioRate=hasAudio?Math.max(8000,Math.min(96000,Math.floor(budget*.12))):0;
  return {videoRate:Math.max(1000,Math.floor(budget-audioRate)),audioRate};
}

// Video-to-WebP targets: use cheaper full-animation probes to locate
// the quality interval, then refine with the original high-effort encoder.
// Only measured complete files can be returned; no scaling or frame dropping.
// Like the existing binary search, refinement assumes approximate monotonicity
// of quality and bytes. The quick lossless estimate is a heuristic, not a proof.
export function useFastVideoWebp(extension,target){
  return ['mp4','mov'].includes(extension) && Number.isFinite(target) && target>0;
}
export async function searchVideoWebp(encode,target,{fineEffort=6,quickIterations=5,earlyFill=1,maxFineAttempts=Infinity,maxQuality=null}={}){
  const manual=Number.isFinite(maxQuality), ceiling=manual?Math.max(1,Math.min(100,Math.round(maxQuality))):100;
  let attempts=0,smallest=null,quickBest=null,fineBest=null;
  const probe=async(q,effort)=>{
    const r={...await encode(q,++attempts,effort),quality:q,compressionLevel:effort};
    if(!smallest||r.size<smallest.size)smallest=r;
    return r;
  };
  const finish=r=>({...r,met:r.size<=target,attempts,...(r.quality<0?{lossless:true}:{})});

  // The input video may contain flat graphics. Preserve true losslessness
  // whenever the low-effort lossless encode already fits; give near-cap
  // lossless candidates the same high-effort opportunity as the old path.
  if(!manual){
  const quickLossless=await probe(-1,1);
  if(quickLossless.size<=target)return finish(quickLossless);
  if(quickLossless.size<=target*4){
    const lossless=await probe(-1,6);
    if(lossless.size<=target)return finish(lossless);
  }

  }
  const quick=async q=>{
    const r=await probe(q,2);
    if(r.size<=target&&(!quickBest||q>quickBest.quality))quickBest=r;
    return r;
  };
  // Manual ceiling is tested first at the final effort. A fitting file needs no search.
  let topSize;
  if(manual){const top=await probe(ceiling,fineEffort);topSize=top.size;if(top.size<=target)return finish(top);}
  const low=await quick(0);
  if(low.size<=target){
    let lo=0,hi=ceiling+1;
    // Five inexpensive probes yield a narrow initial quality interval.
    for(let i=0;i<quickIterations&&hi-lo>1;i++){
      const q=Math.floor((lo+hi)/2),r=await quick(q);
      if(r.size<=target)lo=q;else hi=q;
    }
  }

  const fineSeen=new Map();
  if(manual)fineSeen.set(ceiling,topSize);
  const fine=async q=>{
    if(fineSeen.has(q))return fineSeen.get(q);
    const r=await probe(q,fineEffort);
    if(r.size<=target&&(!fineBest||q>fineBest.quality))fineBest=r;
    // Retain only metadata for non-winning fine probes.
    fineSeen.set(q,r.size);
    return r.size;
  };
  const sufficient=()=>fineBest && (fineBest.quality===ceiling || (earlyFill<1 && fineBest.size>=target*earlyFill) || fineSeen.size>=maxFineAttempts);
  // The high-effort final result is selected using actual encoded bytes,
  // not the low-effort size estimate. First check neighboring qualities,
  // then expand the interval only if the cheap estimate is inaccurate.
  const guess=quickBest?.quality??0;
  let lo=-1,hi=ceiling+1;
  if(await fine(guess)<=target){
    lo=guess;
    for(let step=1;lo<ceiling&&hi===ceiling+1&&!sufficient();step=step*2+1){
      const q=Math.min(ceiling,guess+step);
      if(await fine(q)<=target)lo=q;else hi=q;
    }
  }else{
    hi=guess;
    for(let step=1;lo<0&&hi>0;step=step*2+1){
      const q=Math.max(0,guess-step);
      if(await fine(q)<=target)lo=q;else hi=q;
    }
  }
  if(lo>=0){
    while(hi-lo>1&&lo<ceiling&&!sufficient()){
      const q=Math.floor((lo+hi)/2);
      if(await fine(q)<=target)lo=q;else hi=q;
    }
    return finish(fineBest);
  }
  // Keep the legacy high-quality endpoint check if the lowest precise
  // quality fails. This also handles some nonmonotonic animation sizes.
  if(await fine(ceiling)<=target)return finish(fineBest);
  // A cheap candidate can occasionally be smaller than the precise one.
  // Prefer a verified fitting file rather than misreporting an unmet cap.
  return finish(quickBest||smallest);
}
