// Lossy WebP's animation encoder may coalesce frames. Mux full-size, independent
// WebP frames explicitly to preserve every source frame and its timing.
const text = s => new TextEncoder().encode(s);
function le24(out, offset, value) { out[offset] = value & 255; out[offset + 1] = value >> 8 & 255; out[offset + 2] = value >> 16 & 255; }
function join(parts) { const out = new Uint8Array(parts.reduce((n,p)=>n+p.length,0)); let at=0; for(const p of parts){out.set(p,at);at+=p.length;} return out; }
function chunk(id, payload) { const head = new Uint8Array(8); head.set(text(id)); new DataView(head.buffer).setUint32(4,payload.length,true); return join([head,payload,...(payload.length%2?[new Uint8Array(1)]:[])]); }
function imageChunks(bytes) {
  const parts=[]; const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  for(let i=12;i+8<=bytes.length;){ const id=new TextDecoder().decode(bytes.slice(i,i+4));const size=view.getUint32(i+4,true);const end=i+8+size+(size%2);if(end>bytes.length)throw new Error('WebP frame is truncated');if(['ALPH','VP8 ','VP8L'].includes(id))parts.push(bytes.slice(i,end));i=end; }
  if(!parts.length)throw new Error('WebP frame has no image data');return join(parts);
}
export function muxWebp(frames, width, height, durations) {
  if(!frames.length||width<1||height<1||width>16383||height>16383)throw new Error('WebP 動畫尺寸或影格資料超出支援範圍。');
  const extended=new Uint8Array(10);extended[0]=0x12;le24(extended,4,width-1);le24(extended,7,height-1);
  const parts=[text('WEBP'),chunk('VP8X',extended),chunk('ANIM',new Uint8Array(6))];
  for(let i=0;i<frames.length;i++){
    const header=new Uint8Array(16);le24(header,6,width-1);le24(header,9,height-1);
    le24(header,12,Math.max(1,Math.min(0xffffff,Math.round(durations[i]))));header[15]=2;
    parts.push(chunk('ANMF',join([header,imageChunks(frames[i])])));
  }
  const body=join(parts), riff=new Uint8Array(8);riff.set(text('RIFF'));new DataView(riff.buffer).setUint32(4,body.length,true);
  return new Blob([riff,body],{type:'image/webp'});
}
