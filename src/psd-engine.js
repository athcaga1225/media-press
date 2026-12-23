import {formatBytes} from './search.js';

async function analyze(file){
 const MAX=1024*1024, size=file.size;let bytesRead=0,maxRead=0;
 async function read(p,n){if(!Number.isSafeInteger(p)||!Number.isSafeInteger(n)||p<0||n<0||n>MAX||p+n>size)throw Error('檔案區段超出範圍');const b=await file.slice(p,p+n).arrayBuffer();if(b.byteLength!==n)throw Error('讀取不完整');bytesRead+=n;maxRead=Math.max(maxRead,n);return new DataView(b)}
 const str=(d,p,n)=>String.fromCharCode(...new Uint8Array(d.buffer,d.byteOffset+p,n));
 const u64=(d,p)=>{const n=d.getBigUint64(p);if(n>BigInt(Number.MAX_SAFE_INTEGER))throw Error('區段太大');return Number(n)};
 const h=await read(0,26),v=h.getUint16(4),psb=v===2;if(str(h,0,4)!=='8BPS'||![1,2].includes(v))throw Error('不是有效的 PSD / PSB 標頭');const width=h.getUint32(18),height=h.getUint32(14),depth=h.getUint16(22),mode=h.getUint16(24),channels=h.getUint16(12);if(!width||!height||width>(psb?300000:30000)||height>(psb?300000:30000)||![1,8,16,32].includes(depth)||channels<1||channels>56)throw Error('標頭尺寸或色彩深度無效');
 const length=async(p,n=4)=>{const d=await read(p,n);return n===8?u64(d,0):d.getUint32(0)};const check=(p,end)=>{if(!Number.isSafeInteger(p)||p>end||p<0)throw Error('區段長度無效')};
 let p=26;p+=4+await length(p);check(p,size);const resourceLength=await length(p);p+=4;const re=p+resourceLength;check(re,size);let dpiX=null,dpiY=null,resources=0;
 while(p<re){if(++resources>100000)throw Error('資源數量超過原型上限');if(re-p<12)throw Error('資源結構不完整');const d=await read(p,7);if(str(d,0,4)!=='8BIM')throw Error('不支援的資源標記');const id=d.getUint16(4),nameLen=d.getUint8(6);p+=6+Math.ceil((1+nameLen)/2)*2;check(p+4,re);const n=await length(p);p+=4;check(p+n,re);if(id===1005&&n>=16){const a=await read(p,16);dpiX=a.getUint32(0)/65536;dpiY=a.getUint32(8)/65536;}p+=n+n%2;check(p,re)}
 const lenSize=psb?8:4,maskLen=await length(p,lenSize);p+=lenSize;const maskEnd=p+maskLen;check(maskEnd,size);let pixelChannels=[],count=null,layerBytes=0,layers=[],channelBytes=0,unknown=new Set();
 if(maskLen>=lenSize){layerBytes=await length(p,lenSize);p+=lenSize;const le=p+layerBytes;check(le,maskEnd);if(layerBytes>=2){count=Math.abs((await read(p,2)).getInt16(0));p+=2;
 const longKeys=new Set('LMsk Lr16 Lr32 Layr Mt16 Mt32 Mtrn Alph FMsk lnk2 FEid FXid PxSD'.split(' '));
 for(let i=0;i<count;i++){
 check(p+18,le);const a=await read(p,18);const top=a.getInt32(0),left=a.getInt32(4),bottom=a.getInt32(8),right=a.getInt32(12),nc=a.getUint16(16);p+=18;if(nc>56)throw Error('圖層通道數異常');const channels=[];
 for(let j=0;j<nc;j++){check(p+2+lenSize,le);const q=await read(p,2+lenSize);const n=psb?u64(q,2):q.getUint32(2);channels.push({id:q.getInt16(0),bytes:n});channelBytes+=n;p+=2+lenSize;}
 check(p+16,le);const b=await read(p,16);if(str(b,0,4)!=='8BIM')throw Error('圖層混合標記異常');const blend=str(b,4,4),extra=b.getUint32(12);p+=16;const ee=p+extra;check(ee,le);check(p+4,ee);const mask=await length(p);p+=4;check(p+mask,ee);p+=mask;check(p+4,ee);const ranges=await length(p);p+=4;check(p+ranges,ee);p+=ranges;check(p+1,ee);const nl=(await read(p,1)).getUint8(0);check(p+Math.ceil((nl+1)/4)*4,ee);let name=nl?str(await read(p+1,nl),0,nl):'';p+=Math.ceil((nl+1)/4)*4;const keys=[],features=[];
 while(ee-p>=12){const tag=await read(p,8);const sig=str(tag,0,4),key=str(tag,4,4);if(!['8BIM','8B64'].includes(sig))throw Error('未知圖層附加標記 '+sig);const ls=psb&&(longKeys.has(key)||sig==='8B64')?8:4;check(p+8+ls,ee);const n=await length(p+8,ls);p+=8+ls;check(p+n,ee);keys.push(key);
 if(key==='luni'&&n>=4&&n<=MAX){const u=await read(p,n),num=u.getUint32(0);if(num<=(n-4)/2){let t='';for(let k=0;k<num;k++)t+=String.fromCharCode(u.getUint16(4+k*2));name=t.replace(/\0+$/,'')}}
 p+=n+(n%2);check(p,ee);
 }
 p=ee;const has=(...ks)=>ks.some(k=>keys.includes(k));if(has('TySh','tySh'))features.push('文字');if(has('SoLd','SoLE','PlLd','plLd'))features.push('智慧型物件');if(has('lfx2','lrFX','lmfx'))features.push('圖層效果');if(has('vmsk','vsms','vscg','vogk','vstk'))features.push('向量');if(mask||channels.some(c=>c.id===-2||c.id===-3))features.push('點陣遮色片');if(has('lsct','lsdk'))features.push('群組標記');if(has('levl','curv','hue2','brit','blnc','selc','vibA','expA','SoCo','GdFl','PtFl','CgEd','mixr','blwh','nvrt','thrs','post','grdm','phfl','clrL'))features.push('調整／填色');if(!features.length)features.push('未辨識進階類型');pixelChannels.push(...channels.map(c=>({...c,w:right-left,h:bottom-top})));layers.push({name,width:Math.max(0,right-left),height:Math.max(0,bottom-top),blend,features,keys,channels:channels.length});
 }
 check(p+channelBytes,le);for(const c of pixelChannels){c.offset=p;p+=c.bytes;}
 }}
 const embedded=[],globalWarnings=[]; 
 if(maskLen>=lenSize){try{let g=maskEnd-maskLen;const ll=await length(g,lenSize);g+=lenSize+ll;if(g+4<=maskEnd){const gm=await length(g);g+=4+gm;}const lk=new Set('LMsk Lr16 Lr32 Layr Mt16 Mt32 Mtrn Alph FMsk lnk2 FEid FXid PxSD'.split(' '));
 while(g+12<=maskEnd){const t=await read(g,8),sig=str(t,0,4),key=str(t,4,4);if(!['8BIM','8B64'].includes(sig))throw Error('全域區段標記異常');const ls=psb&&(lk.has(key)||sig==='8B64')?8:4,n=await length(g+8,ls),start=g+8+ls,end=start+n;check(end,maskEnd);
 if(['lnkD','lnk2','lnk3','lnkE'].includes(key)){let z=start;while(z+8<=end){if(embedded.length>=10000)throw Error('素材筆數超出上限');const sz=await length(z,8),a=z+8,b=a+sz;check(b,end);if(sz<9)throw Error('素材紀錄過短');const h=await read(a,9),kind=str(h,0,4),version=h.getUint32(4),idlen=h.getUint8(8);let q=a+9;check(q+idlen+4,b);const id=str(await read(q,idlen),0,idlen);q+=idlen;const nl=await length(q);q+=4;if(nl>32768)throw Error('素材名稱過長');check(q+nl*2+17,b);const nd=await read(q,nl*2);let name='';for(let i=0;i<nl;i++)name+=String.fromCharCode(nd.getUint16(i*2));q+=nl*2;const md=await read(q,17),type=str(md,0,4),dataSize=u64(md,8);q+=17;const item={kind,version,id,name:name.replace(/\0+$/,''),type,size:dataSize,width:null,height:null,status:'未定位'};
 if(kind==='liFD'&&dataSize<=b-q){const probe=await read(q,Math.min(65536,b-q));const signatures=type==='png '?[137,80,78,71,13,10,26,10]:type==='8BPB'||type==='8BPS'?[56,66,80,83]:type==='PDF '?[37,80,68,70,45]:[];let candidates=[];if(signatures.length){for(let i=0;i+26<=probe.byteLength;i++){if(!signatures.every((x,j)=>probe.getUint8(i+j)===x)||q+i+dataSize>b)continue;if(type==='png '){if(str(probe,i+12,4)!=='IHDR'||probe.getUint32(i+8)!==13||dataSize<45)continue;const tail=await read(q+i+dataSize-12,12);if(tail.getUint32(0)!==0||str(tail,4,4)!=='IEND')continue;candidates.push({offset:q+i,width:probe.getUint32(i+16),height:probe.getUint32(i+20)});}else if(type==='8BPB'||type==='8BPS'){const v=probe.getUint16(i+4),w=probe.getUint32(i+18),h=probe.getUint32(i+14);if(![1,2].includes(v)||!w||!h||w>300000||h>300000)continue;candidates.push({offset:q+i,width:w,height:h});}else{candidates.push({});}}}if(candidates.length===1){Object.assign(item,candidates[0]);item.status=type==='PDF '?'PDF 標記候選（不縮放）':'素材標記候選（未解碼）';}else if(candidates.length>1)item.status='多個候選，無法確認';}else if(kind!=='liFD')item.status='外部連結或別名，不處理';embedded.push(item);z=a+Math.ceil(sz/4)*4;check(z,end);}}
 g=start+Math.ceil(n/4)*4;check(g,maskEnd);}
 }catch(e){globalWarnings.push(e.message)}}
 return {embedded,globalWarnings,format:psb?'PSB':'PSD',width,height,depth,mode,channels,dpiX,dpiY,count,size,maskLen,layerBytes,bytesRead,maxRead,layers,channelBytes,pixelChannels};
}
function dimensions(meta,amount,unit,axis,dpi){if(!meta||!Number.isFinite(amount)||amount<=0||!Number.isFinite(dpi)||dpi<1||dpi>2400)return null;const base=axis==='width'?meta.width:meta.height;const px=unit==='px'?amount:unit==='cm'?amount/2.54*dpi:base*amount/100;const factor=px/base;const width=Math.max(1,Math.round(meta.width*factor)),height=Math.max(1,Math.round(meta.height*factor));if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width>300000||height>300000)return null;return {width,height,percent:100*width*height/(meta.width*meta.height)}}
async function inspectNested(file,meta,scale=0.5){const rows=[];let totalRead=0;async function walk(blob,m,path,depth){for(const x of m.embedded.filter(x=>x.type==='8BPB'||x.type==='8BPS')){if(rows.length>=256)throw Error('超過遞迴文件筆數上限');const r={path:[...path,x.name].join(' / '),width:x.width,height:x.height,targetWidth:Math.max(1,Math.round(x.width*scale)),targetHeight:Math.max(1,Math.round(x.height*scale))};rows.push(r);try{if(depth>=6)throw Error('超過遞迴深度上限');if(!Number.isSafeInteger(x.offset)||x.offset+x.size>blob.size)throw Error('無法定位完整內嵌文件');const child=blob.slice(x.offset,x.offset+x.size);const cm=await analyze(child);totalRead+=cm.bytesRead;r.format=cm.format;r.count=cm.count;r.features=Object.fromEntries(['文字','智慧型物件','向量','圖層效果','點陣遮色片'].map(k=>[k,cm.layers.filter(l=>l.features.includes(k)).length]));r.assets=cm.embedded.length;r.warnings=cm.globalWarnings;r.status=cm.globalWarnings.length?'部分分析：'+cm.globalWarnings.join('；'):'結構讀取完成，未縮小';await walk(child,cm,[...path,x.name],depth+1);}catch(e){r.status='分析受限：'+e.message;}}}await walk(file,meta,[],0);return {rows,totalRead};}
// Restricted RGB8 single-layer full-canvas PSB proof of concept.
async function resizeSimplePSB(blob,scale,dpi){
 if(!(scale>0&&scale<=1))throw Error('僅支援縮小');
 const m=await analyze(blob);if(m.format!=='PSB'||m.depth!==8||m.mode!==3||m.channels!==3||m.count!==1||m.embedded.length||m.globalWarnings.length||m.width*m.height>16000000||blob.size>64000000)throw Error('超出單圖層 PSB 原型範圍');
 const l=m.layers[0],allowed=new Set(['luni','lnsr','lyid','clbl','infx','knko','lspf','lclr','shmd','fxrp']);if(l.keys.some(k=>!allowed.has(k))||l.blend!=='norm')throw Error('有未支援的圖層標記');
 const a=new Uint8Array(await blob.arrayBuffer()),d=new DataView(a.buffer),u=(p)=>d.getUint32(p),q=p=>Number(d.getBigUint64(p)),s=(p,n)=>String.fromCharCode(...a.subarray(p,p+n));const W=m.width,H=m.height,w=Math.max(1,Math.round(W*scale)),h=Math.max(1,Math.round(H*scale));let p=26;p+=4+u(p);const resEnd=p+4+u(p);p+=4;let icc=null;while(p<resEnd){const st=p,id=d.getUint16(p+4);p+=6+Math.ceil((1+a[p+6])/2)*2;const n=u(p);p+=4+n+n%2;if(id===1039)icc=a.slice(st,p)}p=resEnd;const end=p+8+q(p);p+=8;const le=p+8+q(p);p+=8;if(d.getInt16(p)!==1)throw Error('不支援合併透明度標記');p+=2;if(d.getInt32(p)!==0||d.getInt32(p+4)!==0||u(p+8)!==H||u(p+12)!==W)throw Error('圖層非全畫布');const nc=d.getUint16(p+16);p+=18;const cs=[];for(let i=0;i<nc;i++){cs.push([d.getInt16(p),q(p+2)]);p+=10}if(nc!==4||![-1,0,1,2].every(k=>cs.some(c=>c[0]===k)))throw Error('通道不支援');const blend=a.slice(p,p+12);if(blend[8]!==255||blend[9]!==0||(blend[10]&2))throw Error('非全不透明可見圖層');const extra=u(p+12);p+=16;if(u(p)!==0)throw Error('遮色片不支援');p+=extra;
 function unpack(start,len,planes){let z=start;const comp=d.getUint16(z);z+=2;const out=Array.from({length:planes},()=>new Uint8Array(W*H));if(comp===0){if(len!==2+planes*W*H)throw Error('RAW 長度錯誤');out.forEach((o,i)=>o.set(a.subarray(z+i*W*H,z+(i+1)*W*H)));return out}if(comp!==1)throw Error('僅支援 RAW/RLE');let r=z+4*H*planes;if(r>start+len)throw Error('RLE 表截斷');for(let c=0;c<planes;c++)for(let y=0;y<H;y++){const n=u(z);z+=4;const e=r+n;if(e>start+len)throw Error('RLE 截斷');let x=0;while(r<e){let t=a[r++];if(t<=127){let k=t+1;if(r+k>e||x+k>W)throw Error('RLE literal 錯誤');out[c].set(a.subarray(r,r+k),y*W+x);r+=k;x+=k}else if(t>=129){let k=257-t;if(r>=e||x+k>W)throw Error('RLE repeat 錯誤');out[c].fill(a[r++],y*W+x,y*W+x+k);x+=k}}if(x!==W)throw Error('RLE 列長度錯誤')}if(r!==start+len)throw Error('RLE 尾端資料不符');return out}
 const planes={};for(const [id,n] of cs){if(p+n>le)throw Error('通道超界');planes[id]=unpack(p,n,1)[0];p+=n}const composite=unpack(end,a.length-end,3);
 function resize(src,alpha){const out=src.map(()=>new Uint8Array(w*h));for(let y=0;y<h;y++){const y0=y*H/h,y1=(y+1)*H/h;for(let x=0;x<w;x++){const x0=x*W/w,x1=(x+1)*W/w;const sums=src.map(()=>0);let weight=0;for(let j=Math.floor(y0);j<Math.ceil(y1);j++)for(let i=Math.floor(x0);i<Math.ceil(x1);i++){const k=j*W+i,area=(Math.min(y1,j+1)-Math.max(y0,j))*(Math.min(x1,i+1)-Math.max(x0,i)),aw=alpha?area*alpha[k]/255:area;weight+=aw;for(let c=0;c<src.length;c++)sums[c]+=src[c][k]*aw}for(let c=0;c<src.length;c++)out[c][y*w+x]=weight?Math.round(sums[c]/weight):0}}return out}
 const [al]=resize([planes[-1]]),rgb=resize([planes[0],planes[1],planes[2]],planes[-1]),merged=resize(composite);
 const bytes=(...v)=>Uint8Array.from(v),be=(n,k=4)=>{const b=new Uint8Array(k);let v=BigInt(n);for(let i=k-1;i>=0;i--){b[i]=Number(v&255n);v>>=8n}return b},ascii=t=>new TextEncoder().encode(t),cat=(...arr)=>{const b=new Uint8Array(arr.reduce((n,x)=>n+x.length,0));let p=0;for(const x of arr){b.set(x,p);p+=x.length}return b};
 // PackBits encoder, per row, PSB uses 32-bit row sizes.
 function packRow(row){const o=[];let i=0;while(i<row.length){let n=1;while(n<128&&i+n<row.length&&row[i+n]===row[i])n++;if(n>=3){o.push(257-n,row[i]);i+=n;continue}const st=i;i+=n;while(i<row.length&&i-st<128){let r=1;while(r<3&&i+r<row.length&&row[i+r]===row[i])r++;if(r>=3)break;i++}o.push(i-st-1,...row.subarray(st,i))}return Uint8Array.from(o)}
 function encode(ps){const rows=[];for(const pl of ps)for(let y=0;y<h;y++)rows.push(packRow(pl.subarray(y*w,(y+1)*w)));const rle=cat(be(1,2),...rows.map(r=>be(r.length)),...rows);const raw=cat(be(0,2),...ps);return rle.length<raw.length?rle:raw}
 const data=[al,...rgb].map(pl=>encode([pl]));const name=l.name||'Layer',unicode=cat(be(name.length),...Array.from({length:name.length},(_,i)=>be(name.charCodeAt(i),2)));const tag=cat(ascii('8BIMluni'),be(unicode.length),unicode);const ex=cat(be(0),be(0),bytes(0,0,0,0),tag);const rec=cat(be(0),be(0),be(h),be(w),be(4,2),...data.map((v,i)=>cat(be(i===0?65535:i-1,2),be(v.length,8))),blend,be(ex.length),ex);let li=cat(be(1,2),rec,...data);if(li.length%2)li=cat(li,bytes(0));const lm=cat(be(li.length,8),li,be(0));const dd=Math.round((dpi||m.dpiX||72)*65536);const resolution=cat(ascii('8BIM'),be(1005,2),bytes(0,0),be(16),be(dd),be(1,2),be(1,2),be(dd),be(1,2),be(1,2));const resources=icc?cat(resolution,icc):resolution;return new Blob([ascii('8BPS'),be(2,2),new Uint8Array(6),be(3,2),be(h),be(w),be(8,2),be(3,2),be(0),be(resources.length),resources,be(lm.length,8),lm,encode(merged)],{type:'application/octet-stream'});
}

const enc=new TextEncoder(), ascii=s=>enc.encode(s), dv=a=>new DataView(a.buffer,a.byteOffset,a.byteLength), str=(a,p,n)=>String.fromCharCode(...a.subarray(p,p+n)), be=(n,k=4)=>{let a=new Uint8Array(k),v=dv(a);if(k===2)v.setUint16(0,n);else if(k===4)v.setUint32(0,n);else v.setBigUint64(0,BigInt(n));return a}, cat=(...a)=>{let o=new Uint8Array(a.reduce((s,b)=>s+b.length,0)),p=0;for(let b of a){o.set(b,p);p+=b.length}return o}, check=(x,s)=>{if(!x)throw Error(s)}, align=(n,k)=>Math.ceil(n/k)*k;
function find(a,k,p=0){let b=typeof k==='string'?ascii(k):k;outer:for(let i=p;i<=a.length-b.length;i++){for(let j=0;j<b.length;j++)if(a[i+j]!==b[j])continue outer;return i}return -1}
function all(a,k){let r=[],p=0;while((p=find(a,k,p))>=0){r.push(p+k.length);p+=k.length}return r}
function scaleD(a,p,n,f){let d=dv(a);for(let i=0;i<n;i++){let x=d.getFloat64(p+i*8);check(Number.isFinite(x),'無效座標');d.setFloat64(p+i*8,x*f)}}
function rect(a,p,f){let d=dv(a),old=Array.from({length:4},(_,i)=>d.getInt32(p+i*4)),v=old.map(x=>Math.round(x*f));for(let i=0;i<2;i++)if(old[i+2]>old[i]&&v[i+2]<=v[i])v[i+2]=v[i]+1;v.forEach((x,i)=>d.setInt32(p+i*4,x));return [old,v]}
const wh=a=>[a[3]-a[1],a[2]-a[0]];
async function inflate(a,expected){let reader=new Blob([a]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(),out=new Uint8Array(expected),p=0;try{while(true){let {done,value}=await reader.read();if(done)break;check(p+value.length<=expected,'解壓長度超限');out.set(value,p);p+=value.length}}finally{await reader.cancel().catch(()=>{})}check(p===expected,'ZIP 長度錯誤');return out}
async function zip(a){return new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())}
async function decode(a,w,h,n=1,ls=2){let d=dv(a),c=d.getUint16(0),total=w*h*n;check(total<=32000000,'單一像素區段超過 32 MP 上限');if(c===0){check(a.length===2+total,'RAW 長度錯誤');return a.slice(2)}if(c===2||c===3){let r=await inflate(a.subarray(2),total);if(c===3)for(let y=0;y<h*n;y++)for(let x=1;x<w;x++)r[y*w+x]+=r[y*w+x-1];return r}check(c===1,'未知壓縮');let out=new Uint8Array(total),p=2+h*n*ls;for(let y=0;y<h*n;y++){let z=2+y*ls,end=p+(ls===2?d.getUint16(z):d.getUint32(z)),x=0;check(end<=a.length,'RLE 超界');while(p<end){let k=a[p++];if(k<128){let l=k+1;check(p+l<=end&&x+l<=w,'RLE literal');out.set(a.subarray(p,p+l),y*w+x);p+=l;x+=l}else if(k>128){let l=257-k;check(p<end&&x+l<=w,'RLE repeat');out.fill(a[p++],y*w+x,y*w+x+l);x+=l}}check(x===w,'RLE row')}check(p===a.length,'RLE 尾端');return out}
function resize(a,w,h,nw,nh){let o=new Uint8Array(nw*nh);for(let y=0;y<nh;y++){let y0=y*h/nh,y1=(y+1)*h/nh;for(let x=0;x<nw;x++){let x0=x*w/nw,x1=(x+1)*w/nw,sum=0;for(let j=Math.floor(y0);j<Math.min(h,Math.ceil(y1));j++)for(let i=Math.floor(x0);i<Math.min(w,Math.ceil(x1));i++)sum+=a[j*w+i]*(Math.min(y1,j+1)-Math.max(y0,j))*(Math.min(x1,i+1)-Math.max(x0,i));o[y*nw+x]=Math.round(sum/((y1-y0)*(x1-x0)))}}return o}
// Version-16 Photoshop artboard descriptor; edit only coordinate fields, retaining all other bytes.
function patchArtboard(a,f,document=false){
 const d=dv(a);let p=0,nodes=0;const take=n=>{check(Number.isSafeInteger(n)&&n>=0&&p+n<=a.length,'Artboard 描述符截斷');let q=p;p+=n;return q};
 const u=()=>d.getUint32(take(4)),sig=()=>str(a,take(4),4),id=()=>{let n=u()||4;return str(a,take(n),n)},unicode=()=>{take(u()*2)},cls=()=>{unicode();id()};
 const read=(type,path,depth)=>{check(depth<32&&++nodes<100000,'Artboard 描述符過大');let q,v,unit;switch(type){
 case 'Objc':case 'GlbO':return obj(path,depth+1);
 case 'VlLs':{let n=u();check(n<=100000,'Artboard 清單過大');for(let j=0;j<n;j++)read(sig(),[],depth+1);return}
 case 'doub':q=take(8);v=d.getFloat64(q);break;
 case 'long':q=take(4);v=d.getInt32(q);break;
 case 'UntF':unit=sig();q=take(8);v=d.getFloat64(q);break;
 case 'UnFl':unit=sig();q=take(4);v=d.getFloat32(q);break;
 case 'TEXT':unicode();return;
 case 'enum':id();id();return;
 case 'bool':take(1);return;
 case 'comp':take(8);return;
 case 'type':case 'GlbC':cls();return;
 case 'alis':case 'tdta':take(u());return;
 default:throw Error('未支援 Artboard 描述符類型 '+type)}
 const [parent,key]=path;let wanted=path.length===2&&(document?['origin','autoExpandOffset'].includes(parent)&&['Hrzn','Vrtc'].includes(key):parent==='artboardRect'&&['Top ','Left','Btom','Rght'].includes(key));
 if(!wanted)return;check(Number.isFinite(v)&&(!unit||unit==='#Pxl'),'未知 Artboard 座標單位');let scaled=type==='long'?Math.round(v*f):v*f;check(Number.isFinite(scaled)&&scaled>=-2147483648&&scaled<=2147483647,'Artboard 座標超界');if(type==='long')d.setInt32(q,scaled);else if(type==='UnFl')d.setFloat32(q,scaled);else d.setFloat64(q,scaled);seen.add(parent+'/'+key);
 };
 const seen=new Set();function obj(path,depth){check(depth<32,'Artboard 描述符巢狀過深');cls();let n=u();check(n<=100000,'Artboard 欄位過多');for(let j=0;j<n;j++){let k=id();read(sig(),[...path,k],depth+1)}}
 check(u()===16,'未支援 Artboard 描述符版本');obj([],0);check(document||['Top ','Left','Btom','Rght'].every(k=>seen.has('artboardRect/'+k)),'Artboard 缺少完整邊界');for(const key of ['origin','autoExpandOffset'])check(!document||seen.has(key+'/Hrzn')===seen.has(key+'/Vrtc'),'Artboard 文件座標不完整');return a;
}
const allowed=new Set('luni lyid lspf lclr shmd fxrp clbl infx knko lnsr PlLd SoLd lsct lfx2 lrFX vogk vowv TySh lyvr vscg vsms vstk SoCo vmsk artb'.split(' '));
function patch(k,a,f,warnings){if(k==='artb'){patchArtboard(a,f)}else if(k==='TySh'){check(dv(a).getUint16(0)===1,'文字版本');scaleD(a,2,6,f)}else if(k==='PlLd'){check(str(a,0,4)==='plcL','置入版本');scaleD(a,9+a[8]+16,8,f)}else if(k==='SoLd'){for(let k of ['TrnfVlLs','nonAffineTransformVlLs']){let q=all(a,k);check(q.length===1&&dv(a).getUint32(q[0])===8,'未知智慧型物件座標');let p=q[0]+4;for(let j=0;j<8;j++,p+=12){check(str(a,p,4)==='doub','座標類型');scaleD(a,p+4,1,f)}}if(find(a,'filterFXList')>=0)warnings.add('智慧型濾鏡尚未完整換算')}else if(k==='fxrp'){check(a.length===16,'fxrp 長度');scaleD(a,0,2,f)}else if(k==='lfx2'){for(let p of all(a,'Scl UntF#Prc'))scaleD(a,p,1,f)}else if(k==='lrFX')warnings.add('舊式圖層效果未換算');else if(['vogk','vstk','vsms'].includes(k)){for(let u of ['#Pxl','#Pnt'])for(let p of all(a,'UntF'+u))scaleD(a,p,1,f);warnings.add('向量描述符僅部分換算')}}
function sourcePatch(a,modern,w,h,nw,nh){let d=dv(a),one=(k,old,v)=>{let p=all(a,k);check(p.length===1&&Math.abs(d.getFloat64(p[0])-old)<1e-6,'未知來源變形 '+k);d.setFloat64(p[0],v)};for(let [k,o,v] of [['Top doub',0,0],['Leftdoub',0,0],['Btomdoub',h,nh],['Rghtdoub',w,nw]])one(k,o,v);if(modern){one('Wdthdoub',w,nw);one('Hghtdoub',h,nh)}for(let [k,f] of [['HrznUnFl#Pxl',nw/w],['VrtcUnFl#Pxl',nh/h]]){let p=all(a,k);if(p.length){check(p.length===1&&d.getUint32(p[0])===16,'未知變形網格');scaleD(a,p[0]+4,16,f)}else check(find(a,'warpCustom')<0,'缺少變形網格')}return a}
async function pngResize(blob,w,h,nw,nh){check(w*h<=32000000,'PNG 超過像素上限');let im=await createImageBitmap(blob);try{check(im.width===w&&im.height===h,'PNG 尺寸不符');let c=new OffscreenCanvas(nw,nh),ctx=c.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(im,0,0,nw,nh);return new Uint8Array(await (await c.convertToBlob({type:'image/png'})).arrayBuffer())}finally{im.close()}}
async function processPSD(file,f,dpi,progress=()=>{}){check(f>0&&f<=1,'只支援縮小');check(file.size<=128*1024*1024,'實驗版限制 128 MiB');let m=await analyze(file);check(m.format==='PSD'&&m.depth===8&&m.mode===3&&m.channels===3&&!m.globalWarnings.length,'目前母文件只支援 RGB 8-bit 三通道 PSD');check(m.width*m.height<=Math.floor(32000000/3),'主畫布超過 16 MP');let b=new Uint8Array(await file.arrayBuffer()),d=dv(b),u=p=>d.getUint32(p),p=26,warnings=new Set(),stats={channels:0,assets:0,retained:0};p+=4+u(p);let re=p+4+u(p);p+=4;let found=false;while(p<re){let id=d.getUint16(p+4);p+=6+align(1+b[p+6],2);let n=u(p);p+=4;if(id===1005&&n===16){d.setUint32(p,Math.round(dpi*65536));d.setUint32(p+8,Math.round(dpi*65536));found=true}p+=align(n,2)}check(found,'缺少解析度資源');let ml=p,end=p+4+u(p);p+=4;let le=p+4+u(p);p+=4;let count=d.getInt16(p);p+=2;let records=[],placements=[];for(let i=0;i<Math.abs(count);i++){let head=b.slice(p,p+18),[old,nu]=rect(head,0,f),nc=dv(head).getUint16(16);p+=18;let cs=[];for(let j=0;j<nc;j++,p+=6)cs.push([d.getInt16(p),u(p+2)]);let blend=b.slice(p,p+12),ex=u(p+12);p+=16;let extra=b.slice(p,p+ex),ed=dv(extra),mask=ed.getUint32(0),om,nm;if(mask){check(mask===20,'不支援遮色片結構');[om,nm]=rect(extra,4,f)}let t=4+mask;t+=4+ed.getUint32(t);t+=align(extra[t]+1,4);while(t+12<=extra.length){let k=str(extra,t+4,4),n=ed.getUint32(t+8);check(str(extra,t,4)==='8BIM'&&allowed.has(k)&&t+12+n<=extra.length,'未支援圖層標記 '+k);let a=extra.subarray(t+12,t+12+n);patch(k,a,f,warnings);if(k==='PlLd'||k==='SoLd')placements.push({k,a});t+=12+align(n,2)}records.push({head,old,nu,cs,blend,extra,om,nm});p+=ex}
let globalStart=le;check(globalStart+4<=end,'全域遮色片缺失');globalStart+=4+u(globalStart);let globalCopy=b.slice(le,end),gp=globalStart-le;while(m.layers.some(l=>l.keys.includes('artb'))&&gp+12<=globalCopy.length){let k=str(globalCopy,gp+4,4),n=dv(globalCopy).getUint32(gp+8),a=gp+12,next=a+align(n,4);check(next<=globalCopy.length,'全域標記超界');if(k==='artd')patchArtboard(globalCopy.subarray(a,a+n),f,true);gp=next}let globals=[globalCopy],g=end;stats.retained=m.embedded.filter(x=>x.kind==='liFD').length;while(g+12<=end){let k=str(b,g+4,4),n=u(g+8),start=g+12,stop=start+n;check(str(b,g,4)==='8BIM'&&stop<=end,'全域區段錯誤');if(k==='lnk2'){let parts=[],z=start;while(z<stop){let size=Number(d.getBigUint64(z)),a=z+8,rec=b.slice(a,a+size),rd=dv(rec),il=rec[8],id=rec.slice(9,9+il),j=9+il,nl=rd.getUint32(j);j+=4+nl*2;let type=str(rec,j,4),old=Number(rd.getBigUint64(j+8));let item=m.embedded.find(x=>x.id===str(id,0,id.length));if(['png ','8BPB'].includes(type)&&item?.offset&&item.offset>=a&&item.offset+old<=a+size){let off=item.offset-a,ww=item.width,hh=item.height,nw=Math.max(1,Math.round(ww*f)),nh=Math.max(1,Math.round(hh*f)),matches=placements.filter(x=>find(x.a,x.k==='PlLd'?id:Uint8Array.from([...id].flatMap(c=>[0,c])))>=0);try{check(matches.some(x=>x.k==='PlLd')&&matches.some(x=>x.k==='SoLd'),'素材配對不足');check(!matches.some(x=>find(x.a,'filterFXList')>=0),'保留智慧型濾鏡素材');let updates=matches.map(x=>sourcePatch(x.a.slice(),x.k==='SoLd',ww,hh,nw,nh));let blob=file.slice(item.offset,item.offset+old),out=type==='png '?await pngResize(blob,ww,hh,nw,nh):new Uint8Array(await (await resizeSimplePSB(blob,f,m.dpiX)).arrayBuffer());matches.forEach((x,i)=>x.a.set(updates[i]));rd.setBigUint64(j+8,BigInt(out.length));rec=cat(rec.subarray(0,off),out,rec.subarray(off+old));stats.assets++}catch(e){stats.retained++;warnings.add('部分內嵌素材保留：'+e.message)}}else{stats.retained++;warnings.add('PDF 或其他未支援素材保留原始資料')}parts.push(be(rec.length,8),rec,new Uint8Array(align(rec.length,4)-rec.length));z=a+align(size,4);progress('處理內嵌素材',Math.min(35,5+30*(z-start)/n))}check(z===stop,'素材區段長度不符');let out=cat(...parts);globals.push(ascii('8BIMlnk2'),be(out.length),out,new Uint8Array(align(out.length,4)-out.length))}else {check(['Patt','Txt2','CAI ','OCIO','GenI','lnkE','FEid','FMsk','cinf','extn'].includes(k),'未知全域標記 '+k);globals.push(b.slice(g,start+align(n,4)))}g=start+align(n,4)}check(g===end,'全域尾端不符');let heads=[],data=[];for(let [i,r] of records.entries()){let desc=[];for(let [id,n] of r.cs){let a=b.subarray(p,p+n);p+=n;check(p<=le,'圖層通道超界');check(id!==-3,'不支援真實遮色片');let [w,h]=wh(id===-2?r.om:r.old),[nw,nh]=wh(id===-2?r.nm:r.nu);if(w&&h){let raw=await decode(a,w,h),out=resize(raw,w,h,nw,nh);a=cat(be(2,2),await zip(out));stats.channels++}desc.push(be(id,2),be(a.length));data.push(a)}heads.push(cat(r.head,...desc,r.blend,be(r.extra.length),r.extra));progress('處理圖層像素',35+55*(i+1)/records.length)}check(le-p>=0&&le-p<=3,'圖層尾端長度');let li=[be(count,2),...heads,...data],len=li.reduce((s,a)=>s+a.length,0);if(len%2){li.push(new Uint8Array(1));len++}let W=m.width,H=m.height,w=Math.max(1,Math.round(W*f)),h=Math.max(1,Math.round(H*f)),merged=await decode(b.subarray(end),W,H,3),planes=[];for(let i=0;i<3;i++)planes.push(resize(merged.subarray(i*W*H,(i+1)*W*H),W,H,w,h));let header=b.slice(0,ml);dv(header).setUint32(14,h);dv(header).setUint32(18,w);let sec=[be(len),...li,...globals],sz=sec.reduce((s,a)=>s+a.length,0);let blob=new Blob([header,be(sz),...sec,be(0,2),...planes]);let verify=await analyze(blob);check(verify.width===w&&verify.height===h&&verify.count===m.count&&!verify.globalWarnings.length,'輸出結構驗證失敗');progress('完成結構驗證',100);return {blob,stats,warnings:[...warnings],width:w,height:h}}


// Staging only: bounded disk copy, verified per chunk. Not a resize engine.
async function stageFile(source,root,progress=()=>{},chunkSize=4*1024*1024){
 if(!Number.isSafeInteger(source.size)||source.size<0||!Number.isInteger(chunkSize)||chunkSize<1||chunkSize>4*1024*1024)throw Error('暫存參數無效');
 const dir=await root.getDirectoryHandle('media-press-lab',{create:true});
 const name='stage-'+crypto.randomUUID();let writer,handle,readback,maxChunk=0;
 try{handle=await dir.getFileHandle(name,{create:true});writer=await handle.createWritable();
 for(let offset=0;offset<source.size;offset+=chunkSize){const n=Math.min(chunkSize,source.size-offset),a=new Uint8Array(await source.slice(offset,offset+n).arrayBuffer());if(a.length!==n)throw Error('來源讀取不完整');await writer.write(a);maxChunk=Math.max(maxChunk,a.length);progress('分段暫存',source.size?50*(offset+n)/source.size:50)}
 await writer.close();writer=null;readback=await handle.getFile();if(readback.size!==source.size)throw Error('暫存容量不符');
 for(let offset=0;offset<source.size;offset+=chunkSize){const n=Math.min(chunkSize,source.size-offset),a=new Uint8Array(await source.slice(offset,offset+n).arrayBuffer()),b=new Uint8Array(await readback.slice(offset,offset+n).arrayBuffer());if(a.length!==n||b.length!==n||a.some((v,i)=>v!==b[i]))throw Error('暫存驗證不符');progress('驗證暫存資料',50+50*(offset+n)/source.size)}
 return {size:source.size,maxChunk};
 }finally{if(writer)try{await writer.abort()}catch{};if(handle)await dir.removeEntry(name)}
}

// Yield to browser events without the timer minimum imposed on hidden pages.
// A fresh channel is closed after delivery; no pending ports remain between jobs.
function yieldPSBTask(){
 return new Promise(resolve=>{
  const channel=new MessageChannel();
  channel.port1.onmessage=()=>{channel.port1.close();channel.port2.close();resolve()};
  channel.port2.postMessage(null);
 });
}

// Bounded, sequential 8-bit channel decode and area resampling. One row at a time.
async function streamPlane(blob,w,h,nw,nh,ls,sink,progress=()=>{}){
 check([w,h,nw,nh].every(n=>Number.isInteger(n)&&n>0&&n<=300000)&&nw<=w&&nh<=h,'通道尺寸無效');
 let windowStart=-1,windowBytes=new Uint8Array(0);const read=async(p,n)=>{check(p>=0&&n>=0&&p+n<=blob.size&&n<=4*1024*1024,'通道讀取超界');if(!n)return new Uint8Array(0);if(blob.sequentialOnly)return new Uint8Array(await blob.slice(p,p+n).arrayBuffer());if(p>=windowStart&&p+n<=windowStart+windowBytes.length)return windowBytes.subarray(p-windowStart,p-windowStart+n);windowStart=p;windowBytes=new Uint8Array(await blob.slice(p,Math.min(blob.size,p+Math.max(n,1024*1024))).arrayBuffer());return windowBytes.subarray(0,n)};
 const c=dv(await read(0,2)).getUint16(0);check(c<=3,'不支援壓縮格式');let pos=2,reader,chunk=new Uint8Array(0),cp=0,table=new Uint8Array(0),ti=-1;
 if(c===0)check(blob.size===2+w*h,'RAW 長度錯誤');
 if(c===1){check(ls===2||ls===4,'RLE 表格式');pos=2+h*ls;check(pos<=blob.size,'RLE 表截斷')}
 if(c>=2)reader=blob.slice(2).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
 let row=new Uint8Array(w),horizontal=new Float64Array(nw),sum=new Float64Array(nw),out=new Uint8Array(nw),oy=0,weight=0;const halfX=w===2*nw,halfY=h===2*nh,sameX=w===nw;const left=new Int32Array(nw),right=new Int32Array(nw),lw=new Float64Array(nw),rw=new Float64Array(nw),inv=new Float64Array(nw);if(!halfX&&!sameX)for(let x=0;x<nw;x++){let a=x*w/nw,b=(x+1)*w/nw;left[x]=Math.floor(a);right[x]=Math.min(w-1,Math.ceil(b)-1);lw[x]=Math.min(b,left[x]+1)-a;rw[x]=b-right[x];inv[x]=1/(b-a)}
 try{for(let y=0;y<h;y++){if(y%128===0&&batchActive){if(batchCancelled)throw Error("使用者已取消處理");if(y%512===0){await yieldPSBTask();if(batchCancelled)throw Error("使用者已取消處理");}}
 if(c===0){row=await read(pos,w);pos+=w}else if(c===1){let block=Math.floor(y/1024);if(block!==ti){table=await read(2+block*1024*ls,Math.min(1024,h-block*1024)*ls);ti=block}let td=dv(table),q=(y%1024)*ls,n=ls===2?td.getUint16(q):td.getUint32(q);check(n<=w*2+1024,'RLE 列過大');let a=await read(pos,n);pos+=n;let i=0,x=0;while(i<a.length){let k=a[i++];if(k<128){let l=k+1;check(i+l<=a.length&&x+l<=w,'RLE literal');row.set(a.subarray(i,i+l),x);i+=l;x+=l}else if(k>128){let l=257-k;check(i<a.length&&x+l<=w,'RLE repeat');row.fill(a[i++],x,x+l);x+=l}}check(x===w,'RLE 列長度')}
 else {let x=0;while(x<w){if(cp===chunk.length){let r=await reader.read();check(!r.done,'ZIP 截斷');chunk=r.value;cp=0}let n=Math.min(w-x,chunk.length-cp);row.set(chunk.subarray(cp,cp+n),x);cp+=n;x+=n}if(c===3)for(let x=1;x<w;x++)row[x]+=row[x-1]}
 if(halfX){for(let x=0;x<nw;x++)horizontal[x]=(row[2*x]+row[2*x+1])*0.5}else if(sameX){horizontal.set(row)}else{for(let x=0;x<nw;x++){let l=left[x],r=right[x];if(l===r){horizontal[x]=row[l];continue}let v=row[l]*lw[x]+row[r]*rw[x];for(let i=l+1;i<r;i++)v+=row[i];horizontal[x]=v*inv[x]}}
 if(halfY){if(y%2===0){sum.set(horizontal)}else{for(let x=0;x<nw;x++)out[x]=Math.round((sum[x]+horizontal[x])*0.5);await sink(out.slice());oy++}}else{let start=y,end=y+1;while(start<end-1e-10&&oy<nh){let boundary=(oy+1)*h/nh,stop=Math.min(end,boundary),v=stop-start;for(let x=0;x<nw;x++)sum[x]+=horizontal[x]*v;weight+=v;start=stop;if(stop>=boundary-1e-10){for(let x=0;x<nw;x++)out[x]=Math.round(sum[x]/weight);await sink(out.slice());oy++;sum.fill(0);weight=0}}}
 if(y%128===0)progress(100*(y+1)/h);
 }check(oy===nh,'輸出列數錯誤');if(c<2)check(pos===blob.size,'通道尾端不符');else{check(cp===chunk.length,'ZIP 多餘像素');let r=await reader.read();while(!r.done&&r.value.length===0)r=await reader.read();check(r.done,'ZIP 多餘資料')}progress(100);return {rows:oy,bytes:nw*nh,compression:c};}finally{if(reader)await reader.cancel().catch(()=>{})}
}
async function testLargeChannel(file,meta,target,root,progress){const c=meta.pixelChannels.filter(c=>c.id>=0&&c.id<=2&&c.w>0&&c.h>0&&c.bytes>2).sort((a,b)=>b.w*b.h-a.w*a.h)[0];check(c,'沒有可測試的 RGB 通道');let f=target.width/meta.width,nw=Math.max(1,Math.round(c.w*f)),nh=Math.max(1,Math.round(c.h*f));let dir=await root.getDirectoryHandle('media-press-lab',{create:true}),name='plane-'+crypto.randomUUID(),writer,handle;try{handle=await dir.getFileHandle(name,{create:true});writer=await handle.createWritable();let buffer=new Uint8Array(4*1024*1024),p=0;const flush=async()=>{if(p){await writer.write(buffer.subarray(0,p));p=0}};let r=await streamPlane(file.slice(c.offset,c.offset+c.bytes),c.w,c.h,nw,nh,meta.format==='PSB'?4:2,async row=>{if(p+row.length>buffer.length)await flush();buffer.set(row,p);p+=row.length},progress);await flush();await writer.close();writer=null;check((await handle.getFile()).size===r.bytes,'暫存輸出長度不符');return {...r,w:c.w,h:c.h,nw,nh}}finally{if(writer)await writer.abort().catch(()=>{});if(handle)await dir.removeEntry(name)}}

// Disk-backed multi-channel processing. Full output is deliberately limited to simple PSB documents.
// Shared bounded file reader: all channel slices reuse the same two 8 MiB blocks.
function cachedSource(file,blockSize=8*1024*1024){
 const cache=new Map();let calls=0,hits=0,retries=0;
 async function block(k){if(cache.has(k)){let v=cache.get(k);cache.delete(k);cache.set(k,v);hits++;return v}let a=k*blockSize,b=Math.min(file.size,a+blockSize),v;for(let i=0;i<3;i++){try{calls++;v=new Uint8Array(await file.slice(a,b).arrayBuffer());check(v.length===b-a,'來源讀取不完整');break}catch(e){if(i===2||!['SecurityError','NotReadableError','AbortError'].includes(e.name))throw Error(`來源讀取 @ ${a} (${e.name}): ${e.message}`);retries++;await new Promise(r=>setTimeout(r,200*(i+1)))}}cache.set(k,v);while(cache.size>2)cache.delete(cache.keys().next().value);return v}
 async function read(a,b){check(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=0&&b>=a&&b<=file.size,'快取讀取超界');let out=new Uint8Array(b-a),p=a;while(p<b){let k=Math.floor(p/blockSize),v=await block(k),off=p-k*blockSize,n=Math.min(b-p,v.length-off);out.set(v.subarray(off,off+n),p-a);p+=n}return out.buffer}
 function view(a,b){return {size:b-a,arrayBuffer:()=>read(a,b),slice:(x=0,y=b-a)=>view(a+Math.min(b-a,Math.max(0,x)),a+Math.min(b-a,Math.max(x,y))),stream(){let p=a;return new ReadableStream({async pull(c){if(p>=b){c.close();return}let end=Math.min(b,p+blockSize);try{c.enqueue(new Uint8Array(await read(p,end)));p=end}catch(e){c.error(e)}}})}}}
 return {...view(0,file.size),stats:()=>({calls,hits,retries}),clear:()=>cache.clear()};
}
async function scanLarge(file,meta){
 const ls=meta.format==='PSB'?8:4, rd=async(p,n)=>{check(n>=0&&n<=4*1024*1024&&p>=0&&p+n<=file.size,'讀取區段超界');return new Uint8Array(await file.slice(p,p+n).arrayBuffer())}, num=async(p,k=4)=>{let d=dv(await rd(p,k));let n=k===8?Number(d.getBigUint64(0)):d.getUint32(0);check(Number.isSafeInteger(n),'長度超界');return n};
 let p=26;p+=4+await num(p);let resourceStart=p,resourceEnd=p+4+await num(p);p=resourceEnd;let maskStart=p,maskEnd=p+ls+await num(p,ls);p+=ls;let layerEnd=p+ls+await num(p,ls);p+=ls;check(layerEnd<=maskEnd&&maskEnd<=file.size,'區段超界');let count=dv(await rd(p,2)).getInt16(0);p+=2;let records=[];
 for(let i=0;i<Math.abs(count);i++){let head=await rd(p,18),d=dv(head),old=Array.from({length:4},(_,j)=>d.getInt32(j*4)),nc=d.getUint16(16);p+=18;let cs=[];for(let j=0;j<nc;j++){let a=dv(await rd(p,2+ls));cs.push({id:a.getInt16(0),bytes:ls===8?Number(a.getBigUint64(2)):a.getUint32(2)});p+=2+ls}let blend=await rd(p,12),ex=await num(p+12);p+=16;let extra=await rd(p,ex);p+=ex;let ed=dv(extra),mask=ed.getUint32(0),om=null;if(mask>=20)om=Array.from({length:4},(_,j)=>ed.getInt32(4+j*4));records.push({head,old,cs,blend,extra,mask,om,keys:meta.layers[i].keys});}
 for(let r of records)for(let c of r.cs){c.offset=p;p+=c.bytes;check(Number.isSafeInteger(p)&&p<=layerEnd,'通道超界')}
 check(layerEnd-p<=3,'圖層尾端不符');return {records,count,ls,resourceStart,resourceEnd,maskStart,maskEnd,layerEnd};
}

// PSB composite RLE stores one table for all planes, not one table per plane.
async function compositePlanes(source,offset,w,h,channels){
 const rd=async(p,n)=>new Uint8Array(await source.slice(p,p+n).arrayBuffer());
 const c=dv(await rd(offset,2)).getUint16(0);let planes=[];
 if(c===0){check(source.size-offset===2+w*h*channels,'RAW 合成預覽長度異常');for(let i=0;i<channels;i++){let p=offset+2+i*w*h;planes.push(new Blob([be(0,2),source.original.slice(p,p+w*h)]))}return planes}
 if(c===2||c===3){
 // One zlib stream contains every composite plane. Expose sequential RAW rows without materializing the image.
 let reader=null,chunk=new Uint8Array(0),cp=0,global=0;
 const pull=async n=>{if(!reader)reader=source.slice(offset+2).stream().pipeThrough(new DecompressionStream('deflate')).getReader();let a=new Uint8Array(n),p=0;while(p<n){if(cp===chunk.length){let x=await reader.read();check(!x.done,'合成 ZIP 截斷');chunk=x.value;cp=0;continue}let k=Math.min(n-p,chunk.length-cp);a.set(chunk.subarray(cp,cp+k),p);cp+=k;p+=k}global+=n;if(c===3)for(let x=1;x<n;x++)a[x]+=a[x-1];if(global===w*h*channels){check(cp===chunk.length,'合成 ZIP 多餘像素');let x=await reader.read();while(!x.done&&!x.value.length)x=await reader.read();check(x.done,'合成 ZIP 多餘資料');reader.releaseLock();reader=null}return a.buffer};
 for(let i=0;i<channels;i++){planes.push({sequentialOnly:true,size:2+w*h,slice(a,b){return {arrayBuffer:async()=>{if(a===0&&b===2)return be(0,2).buffer;check(a>=2&&b-a===w&&global===i*w*h+a-2,'合成 ZIP 必須依序讀取');return pull(w)}}}})}
 planes.cleanup=async()=>{if(reader){await reader.cancel().catch(()=>{});reader.releaseLock();reader=null}};return planes
 }
 check(c===1,'合成預覽目前只支援 RAW/RLE/ZIP');
 let pos=offset+2+4*h*channels;check(pos<=source.size,'合成 RLE 表截斷');
 for(let i=0;i<channels;i++){let ts=offset+2+4*h*i,table=await rd(ts,4*h),d=dv(table),n=0;for(let y=0;y<h;y++)n+=d.getUint32(y*4);check(Number.isSafeInteger(n)&&pos+n<=source.size,'合成 RLE 資料截斷');planes.push(new Blob([be(1,2),table,source.original.slice(pos,pos+n)]));pos+=n}
 check(pos===source.size,'合成 RLE 尾端長度不符');return planes
}
const psbPass=new Set('luni lyid lspf lclr clbl infx knko lnsr lsct lsdk lyvr shmd curv hue2 blnc selc clrL levl brit CgEd phfl vscg'.split(' '));
const psbScaled=new Set('fxrp TySh PlLd SoLd lfx2 lrFX lfxs vsms vowv vogk vstk artb'.split(' '));
function patchLargeRecord(r,f,warnings){
 const a=r.extra,d=dv(a);let mask=d.getUint32(0),p=4+mask;
 if(mask){check(mask===20||mask===36,'尚未支援遮色片結構 '+mask);rect(a,4,f);if(mask===36)rect(a,24,f)}
 check(p+4<=a.length,'混合區段截斷');p+=4+d.getUint32(p);check(p<a.length,'圖層名稱截斷');p+=align(a[p]+1,4);
 const longKeys=new Set('LMsk Lr16 Lr32 Layr Mt16 Mt32 Mtrn Alph FMsk lnk2 FEid FXid PxSD'.split(' '));
 while(p+12<=a.length){let sig=str(a,p,4),k=str(a,p+4,4),ls=sig==='8B64'||longKeys.has(k)?8:4;check(['8BIM','8B64'].includes(sig)&&p+8+ls<=a.length,'圖層標記異常');let n=ls===8?Number(d.getBigUint64(p+8)):d.getUint32(p+8),start=p+8+ls;check(Number.isSafeInteger(n)&&start+n<=a.length,'圖層資料超界');check(psbPass.has(k)||psbScaled.has(k),'未支援標記 '+k);if(k==='lfxs')warnings.add('多重圖層效果 lfxs 尚未換算');else if(psbScaled.has(k))patch(k,a.subarray(start,start+n),f,warnings);p=start+align(n,2)}
 check(p<=a.length&&a.length-p<12,'附加資料尾端異常');
}

async function copyArtboardGlobals(file,start,end,copy,sink,f){let p=start;while(p<end){if(end-p<12){const tail=new Uint8Array(await file.slice(p,end).arrayBuffer());check(tail.every(x=>x===0),'全域標記尾端異常');await copy(file,p,end);break}let tag=new Uint8Array(await file.slice(p,p+12).arrayBuffer()),k=str(tag,4,4),sig=str(tag,0,4),ls=sig==='8B64'||new Set('LMsk Lr16 Lr32 Layr Mt16 Mt32 Mtrn Alph FMsk lnk2 FEid FXid PxSD'.split(' ')).has(k)?8:4;check(['8BIM','8B64'].includes(sig),'全域標記異常');let h=ls===8?new Uint8Array(await file.slice(p,p+16).arrayBuffer()):tag,n=ls===8?Number(dv(h).getBigUint64(8)):dv(h).getUint32(8),a=p+8+ls,next=a+align(n,4);check(Number.isSafeInteger(n)&&next<=end,'全域長度異常');if(k==='artd'){check(n<=4*1024*1024,'Artboard 文件描述符過大');let data=new Uint8Array(await file.slice(a,a+n).arrayBuffer());patchArtboard(data,f,true);await sink(h);await sink(data);await copy(file,a+n,next)}else await copy(file,p,next);p=next}}
async function validateGlobalMask(file,start,end){
 check(end-start>=4,'全域遮色片區段缺失');const n=dv(new Uint8Array(await file.slice(start,start+4).arrayBuffer())).getUint32(0);
 if(!n)return 0;
 check(n>=13&&n<=65536&&start+4+n<=end,'未知全域遮色片長度：'+n);
 const a=new Uint8Array(await file.slice(start+4,start+4+n).arrayBuffer()),d=dv(a);
 check(d.getUint16(10)<=100&&[0,1,128].includes(a[12]),'未知全域遮色片內容：長度 '+n+'、種類 '+a[12]+'、透明度 '+d.getUint16(10));
 check(a.subarray(13).every(v=>v===0),'全域遮色片含未知附加資料');
 return n;
}

async function outputPreflight(file,meta,target,source,s,warnings){
 check(meta.format==='PSB'&&meta.depth===8&&meta.mode===3&&meta.channels===3&&!meta.globalWarnings.length,'完整輸出目前只支援三通道 RGB 8-bit PSB');
 const f=target.width/meta.width;check(f>0&&f<=1,'只支援縮小');await validateGlobalMask(file,s.layerEnd,s.maskEnd);
 for(const [idx,r] of s.records.entries()){try{check(r.cs.every(c=>[-3,-2,-1,0,1,2].includes(c.id)),'未支援額外圖層通道');check(!r.cs.some(c=>c.id===-3)||r.mask===36,'真實遮色片結構待支援');patchLargeRecord({...r,extra:r.extra.slice()},f,warnings)}catch(e){throw Error('輸出預檢｜圖層 '+(idx+1)+'/'+s.records.length+'：'+e.message)}}
 source.original=file;return compositePlanes(source,s.maskEnd,meta.width,meta.height,3)
}
// A single sequential output writer with bounded buffering and in-place metadata backpatch.
// No complete RAW channel spool. ZIP streams are independent for each layer channel.
async function zipRows(produce,sink){
 const z=new CompressionStream('deflate'),w=z.writable.getWriter(),r=z.readable.getReader();let failure=null,used=0,writes=0;const block=new Uint8Array(1024*1024);
 const consume=(async()=>{try{while(true){const x=await r.read();if(x.done)break;await sink(x.value)}}catch(e){failure=e;await r.cancel(e).catch(()=>{});await w.abort(e).catch(()=>{})}})();
 const flush=async()=>{if(failure)throw failure;if(used){await w.write(block.slice(0,used));used=0;writes++}};
 try{await produce(async row=>{if(failure)throw failure;for(let p=0;p<row.length;){let n=Math.min(block.length-used,row.length-p);block.set(row.subarray(p,p+n),used);used+=n;p+=n;if(used===block.length)await flush()}});await flush();await w.close();await consume;if(failure)throw failure;return {writes}}catch(e){await r.cancel(e).catch(()=>{});await w.abort(e).catch(()=>{});await consume;throw failure||e}finally{w.releaseLock();r.releaseLock()}
}
function layerBounds(r,c,f){
 const b=c.id===-2?r.om:c.id===-3&&r.mask===36?Array.from({length:4},(_,j)=>dv(r.extra).getInt32(24+j*4)):r.old;
 check(b,'遮色片座標缺失');let a=new Uint8Array(16);b.forEach((v,i)=>dv(a).setInt32(i*4,v));return [wh(b),wh(rect(a,0,f)[1])]
}
function packRow(row,scratch){const out=scratch||new Uint8Array(row.length+Math.ceil(row.length/128)+2);let p=0,q=0;while(p<row.length){let run=1;while(run<128&&p+run<row.length&&row[p+run]===row[p])run++;if(run>=3){out[q++]=257-run;out[q++]=row[p];p+=run;continue}let start=p;p+=run;while(p<row.length&&p-start<128){let n=1;while(n<128&&p+n<row.length&&row[p+n]===row[p])n++;if(n>=3)break;p+=Math.min(n,128-(p-start))}out[q++]=p-start-1;out.set(row.subarray(start,p),q);q+=p-start}return out.subarray(0,q)}
async function verifyDirectOutput(result,original,meta,target,dpi,oldScan,options){
 const v=await analyze(result);check(v.width===target.width&&v.height===target.height&&v.count===meta.count&&!v.globalWarnings.length,'輸出結構驗證失敗');
 check(Math.abs(v.dpiX-dpi)<0.001&&Math.abs(v.dpiY-dpi)<0.001,'輸出 DPI 驗證失敗');
 check(v.layers.length===meta.layers.length,'圖層數量改變');
 for(let i=0;i<v.layers.length;i++){let a=v.layers[i],b=meta.layers[i];check(a.name===b.name&&a.blend===b.blend&&a.channels===b.channels&&a.keys.join(',')===b.keys.join(','),'圖層 '+(i+1)+' 附加資訊改變')}
 const ns=cachedSource(result);try{let scan=await scanLarge(ns,v);check(scan.count===oldScan.count,'有號圖層數不符');let channels=0;for(let i=0;i<scan.records.length;i++){let a=scan.records[i],b=oldScan.records[i];check(a.cs.length===b.cs.length&&a.old.every((x,j)=>x===dv(b.head).getInt32(j*4)),'圖層座標不符');for(let j=0;j<a.cs.length;j++){let c=a.cs[j],old=b.cs[j];check(c.id===old.id&&c.bytes===old.outBytes,'通道標頭不符');if(c.bytes>2){let mode=dv(new Uint8Array(await ns.slice(c.offset,c.offset+2).arrayBuffer())).getUint16(0);check(mode===2,'輸出通道壓縮格式不符');channels++}}}
 ns.original=result;let planes=await compositePlanes(ns,scan.maskEnd,v.width,v.height,3);await planes.cleanup?.();
 check(v.embedded.length===meta.embedded.length,'素材筆數改變');if(options.preserveAssets===false){for(let i=0;i<v.embedded.length;i++){let a=v.embedded[i],b=meta.embedded[i],c=options.assetChanges?.get(b.id)||b;check(a.id===b.id&&a.kind===b.kind&&a.type===b.type&&a.size===c.size&&a.width===c.width&&a.height===c.height,'素材深度縮小稽核失敗：'+b.id)}}
 if(options.preserveAssets!==false){check(v.embedded.length===meta.embedded.length,'內嵌素材筆數改變');for(let i=0;i<v.embedded.length;i++){let a=v.embedded[i],b=meta.embedded[i];check(a.id===b.id&&a.size===b.size&&a.kind===b.kind&&a.width===b.width&&a.height===b.height,'內嵌素材標頭改變')}check(scan.maskEnd-scan.layerEnd===oldScan.maskEnd-oldScan.layerEnd,'全域資料長度改變')}
 return {layers:v.layers.length,channels,embedded:v.embedded.length,width:v.width,height:v.height,dpi:v.dpiX,globalBytes:scan.maskEnd-scan.layerEnd};
 }finally{ns.clear()}
}
function estimatePSBSize(s,meta,target){
 const f=target.width/meta.width;let fixed=s.resourceEnd+16+2+(s.maskEnd-s.layerEnd),raw=0,low=0,mid=0,high=0;
 for(const r of s.records){fixed+=18+r.cs.length*10+16+r.extra.length;for(const c of r.cs){const [[w,h],[nw,nh]]=layerBounds(r,c,f);if(c.bytes<=2||w<=0||h<=0){fixed+=c.bytes;continue}let n=nw*nh,ratio=Math.max(.005,Math.min(1,(c.bytes-2)/(w*h)));raw+=n;low+=2+n*ratio*.4;mid+=2+n*ratio;high+=2+n*Math.min(1.02,ratio*2.5)}}
 const n=target.width*target.height*3,old=meta.width*meta.height*3,ratio=Math.max(.005,Math.min(1,(meta.size-s.maskEnd-2)/old));raw+=n;fixed+=2+target.height*12;
 low+=n*ratio*.4;mid+=n*ratio;high+=n*Math.min(1.02,ratio*2.5);
 return {low:Math.ceil(fixed+low),mid:Math.ceil(fixed+mid),high:Math.ceil(fixed+high),fixed,raw,upper:Math.ceil(fixed+raw*1.02+65536*s.records.length)};
}
async function acquireOutputLease(name,locks=globalThis.navigator?.locks){
 if(!locks?.request)return null;
 let release,readyResolve,readyReject;const ready=new Promise((res,rej)=>{readyResolve=res;readyReject=rej}),hold=new Promise(res=>{release=res});
 const task=locks.request('media-press-output:'+name,{mode:'exclusive',ifAvailable:true},async lock=>{if(!lock){readyResolve(false);return}readyResolve(true);await hold});
 task.catch(readyReject);if(!await ready)return false;return async()=>{release();await task};
}
async function deleteIdleOutput(dir,name,locks=globalThis.navigator?.locks){
 check(/^direct-locked-[0-9a-f-]+\.psb$/i.test(name),'舊版輸出不支援安全跨分頁刪除');
 check(locks?.request,'此瀏覽器不支援跨分頁安全鎖，請由原分頁清除暫存');
 const release=await acquireOutputLease(name,locks);check(release,'此輸出正在其他分頁使用');
 try{await dir.removeEntry(name)}finally{await release()}
}
async function inspectLabStorage(root){
 const dir=await root.getDirectoryHandle('media-press-lab',{create:true});let entries=[];for await(const [name,h] of dir.entries()){if(h.kind!=='file'||!/^direct-(?:locked-)?[0-9a-f-]+\.psb$/i.test(name))continue;try{const f=await h.getFile();entries.push({name,size:f.size,lastModified:f.lastModified,lockProtected:name.startsWith('direct-locked-')})}catch{}}
 return {dir,entries,bytes:entries.reduce((n,e)=>n+e.size,0)};
}
async function directPSB(file,meta,target,root,progress,dpi,depth=0,options={}){
 check(depth<=4,'巢狀文件超過深度限制');const source=cachedSource(file);let dir,writer,name,lease,phase='輸出預檢',count=0,done=0,layer=0,channel='—',assets=0,retained=0;const warnings=new Set(),children=[],assetChanges=new Map();let composites=null;
 const started=performance.now(),timings={};let phaseStart=started;const mark=next=>{const now=performance.now();timings[phase]=(timings[phase]??0)+now-phaseStart;phase=next;phaseStart=now;};
 let pos=0,flushed=0,bp=0,quotaPeak=null,lastQuotaCheck=0,buf=new Uint8Array(4*1024*1024);
 const cancel=()=>{if(batchCancelled)throw Error('使用者已取消處理')};
 const flush=async()=>{if(bp){await writer.write(buf.subarray(0,bp));flushed+=bp;bp=0;if(flushed-lastQuotaCheck>=256*1024*1024){lastQuotaCheck=flushed;let e=await navigator.storage?.estimate?.().catch(()=>null);if(Number.isFinite(e?.usage))quotaPeak=Math.max(quotaPeak??0,e.usage);}}};
 const sink=async a=>{for(let p=0;p<a.length;){cancel();let n=Math.min(buf.length-bp,a.length-p);buf.set(a.subarray(p,p+n),bp);bp+=n;p+=n;pos+=n;if(bp===buf.length)await flush()}};
 const copy=async(blob,a=0,b=blob.size)=>{for(let p=a;p<b;p+=4*1024*1024){cancel();await sink(new Uint8Array(await blob.slice(p,Math.min(b,p+4*1024*1024)).arrayBuffer()))}};
 const backpatch=async(p,a)=>{await flush();await writer.write({type:'write',position:p,data:a});await writer.seek(pos)};
 try{
 const s=await scanLarge(source,meta),f=target.width/meta.width;composites=await outputPreflight(file,meta,target,source,s,warnings);
 const channels=s.records.reduce((n,r)=>n+r.cs.length,0);
 let estimate=await navigator.storage?.estimate?.().catch(()=>null);const free=estimate?.quota!=null&&estimate?.usage!=null?Math.max(0,estimate.quota-estimate.usage):null;
 const sizeEstimate=estimatePSBSize(s,meta,target);quotaPeak=estimate?.usage??null;
 const rawBytes=s.records.reduce((sum,r)=>sum+r.cs.reduce((n,c)=>{const [[w,h],[nw,nh]]=layerBounds(r,c,f);return n+(w>0&&h>0&&c.bytes>2?nw*nh:0)},0),0)+target.width*target.height*3;
 const globalBytes=s.maskEnd-s.layerEnd;const rough=rawBytes+globalBytes+s.resourceEnd+16*1024*1024;
 if(free!==null)check(free>=sizeEstimate.fixed+Math.min(1024*1024,sizeEstimate.raw),'瀏覽器儲存配額不足（剩餘 '+formatBytes(free)+'）');
 if(depth===0)progress('配額剩餘 '+(free===null?'未知':formatBytes(free))+'；未壓縮參考 '+formatBytes(rough)+'（非最低需求）',0);
 mark('建立單一輸出');dir=await root.getDirectoryHandle('media-press-lab',{create:true});name='direct-locked-'+crypto.randomUUID()+'.psb';lease=await acquireOutputLease(name);check(lease!==false,'無法鎖定輸出');writer=await (await dir.getFileHandle(name,{create:true})).createWritable();
 check(s.resourceEnd<=16*1024*1024,'資源區段太大');let header=new Uint8Array(await file.slice(0,s.resourceEnd).arrayBuffer()),hd=dv(header);hd.setUint32(14,target.height);hd.setUint32(18,target.width);let p=s.resourceStart+4,found=false;
 while(p<s.resourceEnd){let id=hd.getUint16(p+4);p+=6+align(1+header[p+6],2);let n=hd.getUint32(p);p+=4;check(p+n<=header.length,'資源異常');if(id===1005&&n>=16){hd.setUint32(p,Math.round(dpi*65536));hd.setUint32(p+8,Math.round(dpi*65536));found=true}p+=align(n,2)}check(found,'缺少 DPI 資源');
 await sink(header);const maskPos=pos;await sink(be(0,8));const liPos=pos;await sink(be(0,8));const liStart=pos;await sink(be(s.count,2));
 // Reserve fixed-size layer records, retaining metadata for later smart-object source updates.
 for(const r of s.records){r.bounds=r.cs.map(c=>layerBounds(r,c,f));rect(r.head,0,f);patchLargeRecord(r,f,warnings);r.headerPos=pos;let desc=r.cs.flatMap(c=>[be(c.id,2),be(0,8)]);await sink(cat(r.head,...desc,r.blend,be(r.extra.length),r.extra))}
 const weight=(r,j)=>{const c=r.cs[j],[[w,h],[nw,nh]]=r.bounds[j];return c.bytes>2&&w>0&&h>0?w*h+nw*nh:0};const workTotal=s.records.reduce((n,r)=>n+r.cs.reduce((m,c,j)=>m+weight(r,j),0),0);let workDone=0;
 mark('壓縮圖層像素');const live=(r,j)=>{const c=r.cs[j],[[w,h]]=r.bounds[j];return w>0&&h>0&&c.bytes>2};
 // Look ahead over several channels, but bound how many finished results may wait in memory.
 const plan=options.pool?s.records.flatMap(r=>r.cs.map((c,j)=>({r,j,c})).filter(x=>live(x.r,x.j))):[];let planned=0,ahead=0,partial=0;const aheadLimit=192*1024*1024;
 const dispatch=()=>{while(planned<plan.length){const x=plan[planned],[[w,h],[nw,nh]]=x.r.bounds[x.j],size=nw*nh;if(ahead&&ahead+size>aheadLimit)break;ahead+=size;planned++;x.c.share=0;const load=weight(x.r,x.j);
  x.c.job=options.pool.run({offset:x.c.offset,bytes:x.c.bytes,w,h,nw,nh},p=>{const share=load*p/100;partial+=share-x.c.share;x.c.share=share;progress('圖層 '+layer+'/'+s.records.length+' · ZIP 通道 '+(done+1)+'/'+channels,85*(workDone+partial)/Math.max(1,workTotal))})}};
 for(const r of s.records){layer++;for(let j=0;j<r.cs.length;j++){const c=r.cs[j];channel=c.id;const [[w,h],[nw,nh]]=r.bounds[j],start=pos;
 if(live(r,j)){dispatch();await sink(be(2,2));const chunks=c.job?await c.job:null;cancel();
 if(chunks){for(let i=0;i<chunks.length;i++){await sink(chunks[i]);chunks[i]=null}}
 else await zipRows(push=>streamPlane(source.slice(c.offset,c.offset+c.bytes),w,h,nw,nh,4,push,p=>progress('圖層 '+layer+'/'+s.records.length+' · ZIP 通道 '+(done+1)+'/'+channels,85*(workDone+partial-(c.share||0)+weight(r,j)*p/100)/Math.max(1,workTotal))),sink);
 if(c.job){ahead-=nw*nh;partial-=c.share;c.job=null}count++}
 else{check(c.bytes<=2,'空圖層通道異常');await copy(file,c.offset,c.offset+c.bytes)}
 c.outBytes=pos-start;done++;workDone+=weight(r,j);progress('圖層 '+layer+'/'+s.records.length+' · ZIP 通道 '+done+'/'+channels,85*(workDone+partial)/Math.max(1,workTotal))}}
 if((pos-liStart)%2)await sink(new Uint8Array(1));const liLength=pos-liStart;
 // Rewrite global blocks sequentially. Only replace recognized embedded assets with validated placement pairs.
 mark('處理內嵌素材');const read=async(p,n)=>new Uint8Array(await file.slice(p,p+n).arrayBuffer());
 const read64=async p=>Number(dv(await read(p,8)).getBigUint64(0));
 const gm=await validateGlobalMask(file,s.layerEnd,s.maskEnd);let g=s.layerEnd+4+gm;await copy(file,s.layerEnd,g);
 const longKeys=new Set('LMsk Lr16 Lr32 Layr Mt16 Mt32 Mtrn Alph FMsk lnk2 FEid FXid PxSD'.split(' '));
 const placements=[];for(const r of s.records){const a=r.extra,d=dv(a);let t=4+r.mask;t+=4+d.getUint32(t);t+=align(a[t]+1,4);while(t+12<=a.length){let sig=str(a,t,4),k=str(a,t+4,4),ls=sig==='8B64'||longKeys.has(k)?8:4,n=ls===8?Number(d.getBigUint64(t+8)):d.getUint32(t+8),start=t+8+ls;if(k==='PlLd'||k==='SoLd')placements.push({k,a:a.subarray(start,start+n)});t=start+align(n,2)}}
 const seen=new Set();
 if(options.preserveAssets!==false){if(meta.layers.some(l=>l.keys.includes('artb'))){await copyArtboardGlobals(file,g,s.maskEnd,copy,sink,f)}else{const from=g;for(let p=g;p<s.maskEnd;p+=4*1024*1024){let next=Math.min(s.maskEnd,p+4*1024*1024);await copy(file,p,next);progress('保留智慧型物件素材',85+8*(next-from)/Math.max(1,s.maskEnd-from))}}g=s.maskEnd;retained=meta.embedded.filter(x=>x.kind==='liFD').length;}
 while(g+12<=s.maskEnd){cancel();const tag=await read(g,8),sig=str(tag,0,4),k=str(tag,4,4),ls=sig==='8B64'||longKeys.has(k)?8:4;check(['8BIM','8B64'].includes(sig),'全域標記異常');const n=ls===8?await read64(g+8):dv(await read(g+8,4)).getUint32(0),start=g+8+ls,end=start+n,next=start+align(n,4);check(Number.isSafeInteger(n)&&next<=s.maskEnd,'全域長度異常');
 if(!['lnk2','lnkD','lnk3'].includes(k)){await copy(file,g,next);g=next;continue}
 await sink(tag);let tagLenPos=pos;await sink(be(0,ls));let tagStart=pos,z=start;
 while(z+8<=end){let size=await read64(z),a=z+8,b=a+size,nextRec=a+align(size,4);check(Number.isSafeInteger(size)&&size>=9&&nextRec<=end,'內嵌紀錄長度異常');
 let h=await read(a,9),il=h[8],id=await read(a+9,il),idStr=str(id,0,id.length),j=a+9+il,nl=dv(await read(j,4)).getUint32(0);j+=4+nl*2;check(j+17<=b,'內嵌紀錄標頭異常');let md=await read(j,17),type=str(md,0,4),old=Number(dv(md).getBigUint64(8));let item=meta.embedded.find(x=>x.id===idStr&&x.offset>=a&&x.offset+old<=b);let replacement=null,cleanup=null,updates=null,matches=[];
 if(options.preserveAssets===false&&item&&item.kind==='liFD'&&['png ','8BPB','8BPS'].includes(type)&&f<1&&!seen.has(idStr)&&meta.embedded.filter(x=>x.id===idStr).length===1){try{
 const ww=item.width,hh=item.height,nw=Math.max(1,Math.round(ww*f)),nh=Math.max(1,Math.round(hh*f));check(ww>0&&hh>0,'素材尺寸未知');
 matches=placements.filter(x=>find(x.a,x.k==='PlLd'?id:Uint8Array.from([...id].flatMap(c=>[0,c])))>=0);check(matches.some(x=>x.k==='PlLd')&&matches.some(x=>x.k==='SoLd'),'素材配對不足');check(!matches.some(x=>find(x.a,'filterFXList')>=0),'智慧型濾鏡保留原素材');updates=matches.map(x=>sourcePatch(x.a.slice(),x.k==='SoLd',ww,hh,nw,nh));
 let child=file.slice(item.offset,item.offset+old);
 if(type==='png '){check(child.size<=128*1024*1024,'PNG 編碼資料過大');replacement=new Blob([await pngResize(child,ww,hh,nw,nh)])}
 else {let cm=await analyze(child);if(cm.format==='PSB'){let cr=await directPSB(child,cm,{width:nw,height:nh},root,(label,p)=>progress('內嵌 PSB '+label,85+p*.08),cm.dpiX||72,depth+1,{...options,pool:null});replacement=cr.result;cleanup=cr.cleanup;for(const w of cr.warnings)warnings.add(w);assets+=cr.assets||0;retained+=cr.retained||0}
 else{let cr=await processPSD(child,f,cm.dpiX||72);replacement=cr.blob;for(const w of cr.warnings)warnings.add(w);assets+=cr.stats.assets;retained+=cr.stats.retained}}
 }catch(e){if(batchCancelled)throw e;replacement=null;if(cleanup)await cleanup().catch(()=>{});cleanup=null;warnings.add('內嵌素材保留：'+e.message)}}
 if(replacement&&replacement.size>=old){if(cleanup)await cleanup();cleanup=null;replacement=null;warnings.add('內嵌素材縮小後未節省容量，保留原素材')}
 if(replacement){try{let newSize=size-old+replacement.size;await sink(be(newSize,8));await copy(file,a,j+8);await sink(be(replacement.size,8));await copy(file,j+16,item.offset);await copy(replacement);await copy(file,item.offset+old,b);await sink(new Uint8Array(align(newSize,4)-newSize));matches.forEach((x,i)=>x.a.set(updates[i]));seen.add(idStr);assetChanges.set(idStr,{size:replacement.size,width:Math.max(1,Math.round(item.width*f)),height:Math.max(1,Math.round(item.height*f))});assets++}finally{if(cleanup)await cleanup().catch(()=>{})}}
 else{await copy(file,z,nextRec);if(str(h,0,4)==='liFD'){retained++;warnings.add('部分內嵌素材未縮小（含向量或未支援格式）')}}
 z=nextRec;progress('處理內嵌素材',85+8*(z-start)/Math.max(1,n))}
 check(z===end,'內嵌區段尾端異常');let newLen=pos-tagStart;check(ls===8||newLen<=0xffffffff,'內嵌區段超過32-bit長度');await backpatch(tagLenPos,be(newLen,ls));await sink(new Uint8Array(align(newLen,4)-newLen));g=next}
 if(g<s.maskEnd)await copy(file,g,s.maskEnd);
 const maskLength=pos-liPos;mark('寫入合成預覽');if(options.zipComposite){await sink(be(2,2));await zipRows(async push=>{for(let i=0;i<3;i++)await streamPlane(composites[i],meta.width,meta.height,target.width,target.height,4,push,p=>progress('壓縮合成預覽',93+6*(i+p/100)/3))},sink)}else{
 // Match Photoshop source's RLE composite layout; reserve all row lengths, then backpatch.
 await sink(be(1,2));const tablePos=pos,table=new Uint8Array(3*target.height*4),td=dv(table);await sink(table);let y=0;const scratch=new Uint8Array(target.width+Math.ceil(target.width/128)+2);
 for(let i=0;i<3;i++)await streamPlane(composites[i],meta.width,meta.height,target.width,target.height,4,async row=>{let a=packRow(row,scratch);td.setUint32(y++*4,a.length);await sink(a)},p=>progress('RLE 合成預覽',93+6*(i+p/100)/3));
 check(y===3*target.height,'合成列數錯誤');await backpatch(tablePos,table)
 }
 mark('回填長度');await flush();await backpatch(maskPos,be(maskLength,8));await backpatch(liPos,be(liLength,8));let pending=[],pendingSize=0,pendingPos=0;const flushRecords=async()=>{if(pendingSize){await backpatch(pendingPos,cat(...pending));pending=[];pendingSize=0}};for(const r of s.records){let desc=r.cs.flatMap(c=>[be(c.id,2),be(c.outBytes,8)]),a=cat(r.head,...desc,r.blend,be(r.extra.length),r.extra);if(pendingSize&&(pendingSize+a.length>4*1024*1024||pendingPos+pendingSize!==r.headerPos))await flushRecords();if(!pendingSize)pendingPos=r.headerPos;pending.push(a);pendingSize+=a.length}await flushRecords();
 await writer.close();writer=null;let result=await (await dir.getFileHandle(name)).getFile();mark('驗證輸出');check(result.size===pos,'輸出檔案長度不符');progress('驗證輸出結構',99);let audit=await verifyDirectOutput(result,file,meta,target,dpi,s,{...options,assetChanges});progress('完成結構驗證',100);
 mark('完成');warnings.add('向量及圖層效果仍部分換算，須 Photoshop 驗收');return {timings:{totalMs:performance.now()-started,phasesMs:timings},result,count,skipped:0,total:0,assets,retained,assetChanges:[...assetChanges].map(([id,v])=>({id,...v})),audit,storage:{outputBytes:result.size,rawSpoolBytes:0,quotaBefore:estimate?.usage??null,quotaPeak,estimate:sizeEstimate,quotaAfter:(await navigator.storage?.estimate?.().catch(()=>null))?.usage??null},quotaBefore:free,rawReference:rough,warnings:[...warnings],outputName:name,cleanup:async()=>{await dir.removeEntry(name);await lease?.();lease=null}};
 }catch(e){
 const failures=[];
 if(writer)try{await writer.abort()}catch(err){failures.push('停止寫入：'+err.message)}
 // Never remove a path for which another tab holds the lease.
 if(dir&&name&&lease!==false)try{await dir.removeEntry(name)}catch(err){if(err.name!=='NotFoundError')failures.push('刪除未完成輸出：'+err.message)}
 if(typeof lease==='function')try{await lease()}catch(err){failures.push('釋放輸出鎖：'+err.message)}
 const detail=e?.name==='QuotaExceededError'?'暫存空間不足（QuotaExceededError）：'+e.message:e.message;
 const cleanupNote=failures.length?'；暫存清理未完成（'+failures.join('；')+'），可能仍占用空間':'';
 throw new Error(phase+'｜圖層 '+layer+'｜通道 '+channel+'：'+detail+cleanupNote,{cause:e})
 }finally{try{await composites?.cleanup?.()}finally{source.clear()}}
}

async function largeBatch(file,meta,target,root,progress,output=false,dpi=72,dry=false){
 check(meta.depth===8&&meta.mode===3,'僅支援 RGB 8-bit');const source=cachedSource(file);source.original=file;let phase="掃描圖層",layer=0,channel="—";const s=await scanLarge(source,meta).catch(e=>{throw Error(`${phase}：${e.name} ${e.message}`)}),f=target.width/meta.width;check(f>0&&f<=1,'只支援縮小');
 const warnings=new Set();let composites=null,globalLength=s.maskEnd-s.layerEnd;
 if(output){check(meta.format==='PSB'&&meta.channels===3&&!meta.globalWarnings.length,'完整輸出目前只支援三通道 PSB');check(globalLength>=4,'全域區段異常');const gm=await validateGlobalMask(file,s.layerEnd,s.maskEnd);for(const [idx,r] of s.records.entries()){try{check(r.cs.every(c=>[-3,-2,-1,0,1,2].includes(c.id)),'未支援額外圖層通道');check(!r.cs.some(c=>c.id===-3)||r.mask===36,'真實遮色片結構待支援');patchLargeRecord({...r,extra:r.extra.slice()},f,warnings)}catch(e){throw Error('輸出預檢｜圖層 '+(idx+1)+'/'+s.records.length+'：'+e.message)}}composites=await compositePlanes(source,s.maskEnd,meta.width,meta.height,3);warnings.add('內嵌智慧型物件原始素材與全域資料暫保留；部分向量及圖層效果未完整換算，僅限實驗驗收')}
 let dir=null,handle=null;const name='batch-'+crypto.randomUUID();let writer=null,keep=false;let total=0,done=0,skipped=0,heads=[],count=0;const channels=s.records.reduce((n,r)=>n+r.cs.length,0);let buffer=new Uint8Array(4*1024*1024),bp=0;
 const flush=async()=>{if(dry){bp=0;return}if(bp){try{await writer.write(buffer.subarray(0,bp))}catch(e){throw Error(`暫存寫入 (${e.name}): ${e.message}`)}bp=0}},sink=async a=>{if(bp+a.length>buffer.length)await flush();buffer.set(a,bp);bp+=a.length};
 try{if(!dry){phase="取得 OPFS 子目錄";progress(phase,0);dir=await root.getDirectoryHandle("media-press-lab",{create:true});phase="建立暫存檔案";progress(phase,0);handle=await dir.getFileHandle(name,{create:true});phase="開啟暫存寫入器";progress(phase,0);writer=await handle.createWritable()}for(let r of s.records){if(batchActive&&batchCancelled)throw Error("使用者已取消處理");layer++;let [old,nu]=rect(r.head,0,f),desc=[];for(let c of r.cs){channel=c.id;phase="解碼／縮小";let bounds=c.id===-2?r.om:c.id===-3&&r.mask===36?Array.from({length:4},(_,j)=>dv(r.extra).getInt32(24+j*4)):old;if((c.id===-3&&r.mask!==36)||!bounds){if(output)throw Error('不支援遮色片');skipped++;done++;continue}let [w,h]=wh(bounds),[nw,nh]=c.id===-2?wh(rect(r.extra.slice(),4,f)[1]):c.id===-3?wh(rect(r.extra.slice(),24,f)[1]):wh(nu);let n=c.bytes;if(w>0&&h>0&&n>2){await sink(be(0,2));await streamPlane(source.slice(c.offset,c.offset+n),w,h,nw,nh,s.ls/2,sink,p=>progress(`圖層 ${layer}/${s.records.length} · 通道 ${done+1}/${channels}`,100*(done+p/100)/(channels+(output?3:0))));n=2+nw*nh;total+=n;count++}else{check(n<=2,'空圖層通道異常');if(n)await sink(new Uint8Array(await file.slice(c.offset,c.offset+n).arrayBuffer()));total+=n}desc.push(be(c.id,2),be(n,s.ls));done++;progress(`圖層 ${layer}/${s.records.length} · 通道 ${done+1}/${channels}`,100*done/(channels+(output?3:0)))}heads.push(cat(r.head,...desc,r.blend,be(r.extra.length),r.extra))}
 await flush();if(dry)return {count,skipped,total,io:source.stats()};phase="關閉暫存寫入器";await writer.close();writer=null;phase="讀回暫存檔案";let staged=await handle.getFile();check(staged.size===total,'暫存長度不符');if(!output)return {count,skipped,total,io:source.stats()};
 // Stream final file into a separate OPFS file; preserve the layer channel spool until copying finishes.
 let header=new Uint8Array(await file.slice(0,s.resourceEnd).arrayBuffer());check(header.length<=16*1024*1024,'資源區段太大');let hd=dv(header);hd.setUint32(14,target.height);hd.setUint32(18,target.width);let p=s.resourceStart+4,found=false;while(p<s.resourceEnd){let id=hd.getUint16(p+4);p+=6+align(1+header[p+6],2);let n=hd.getUint32(p);p+=4;check(p+n<=header.length,'資源異常');if(id===1005&&n===16){hd.setUint32(p,Math.round(dpi*65536));hd.setUint32(p+8,Math.round(dpi*65536));found=true}p+=align(n,2)}check(found,'缺少 DPI 資源');let hbytes=heads.reduce((n,a)=>n+a.length,0),li=2+hbytes+total,pad=li%2;li+=pad;let outName='output-'+crypto.randomUUID()+'.psb',oh=await dir.getFileHandle(outName,{create:true}),ow=null;try{ow=await oh.createWritable();await ow.write(header);await ow.write(be(8+li+globalLength,8));await ow.write(be(li,8));await ow.write(be(s.count,2));for(let a of heads)await ow.write(a);for(let off=0;off<staged.size;off+=4*1024*1024)await ow.write(await staged.slice(off,off+4*1024*1024).arrayBuffer());if(pad)await ow.write(new Uint8Array(1));for(let off=s.layerEnd;off<s.maskEnd;off+=4*1024*1024){if(batchCancelled)throw Error('使用者已取消處理');await ow.write(await file.slice(off,Math.min(s.maskEnd,off+4*1024*1024)).arrayBuffer())}await ow.write(be(0,2));for(let i=0;i<3;i++){let plane=composites[i];await streamPlane(plane,meta.width,meta.height,target.width,target.height,4,async row=>ow.write(row),p=>progress('處理合成預覽',100*(channels+i+p/100)/(channels+3)))}await ow.close();ow=null;let result=await oh.getFile(),v=await analyze(result);check(v.width===target.width&&v.height===target.height&&v.count===meta.count&&!v.globalWarnings.length,'輸出驗證失敗');return {count,skipped,total,result,warnings:[...warnings],cleanup:()=>dir.removeEntry(outName)}}catch(e){if(ow)await ow.abort().catch(()=>{});await dir.removeEntry(outName).catch(()=>{});throw e}
 }catch(e){let io=source.stats();throw Error(`${phase}｜圖層 ${layer}/${s.records.length}｜通道 ${channel}｜來源讀取 ${io.calls} 次、重試 ${io.retries} 次：${e.name} ${e.message}`)}finally{source.clear();if(writer)await writer.abort().catch(()=>{});if(dir)await dir.removeEntry(name).catch(()=>{})}
}


let batchActive=false,batchCancelled=false;
export {streamPlane,zipRows,patchArtboard,analyze,dimensions,estimatePSBSize,scanLarge,cachedSource,directPSB,processPSD,inspectLabStorage,deleteIdleOutput};
export function beginPSB(){batchActive=true;batchCancelled=false}
export function cancelPSB(){batchCancelled=true}
export function endPSB(){batchActive=false;batchCancelled=false}

