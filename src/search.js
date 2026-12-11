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
