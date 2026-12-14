/** Wall-clock processing time, excluding time waiting in the queue. */
export const elapsedText=ms=>{const s=Math.max(0,Math.floor(ms/1000));return (s>=3600?Math.floor(s/3600)+' 小時 ':'')+(s>=60?Math.floor(s%3600/60)+' 分 ':'')+s%60+' 秒'};
