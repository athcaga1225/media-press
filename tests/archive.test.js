import test from 'node:test';
import assert from 'node:assert/strict';
import {ZipReader,BlobReader,Uint8ArrayWriter} from '@zip.js/zip.js';
import {createResultZip,uniqueArchiveNames,resultFilename} from '../src/archive.js';
const item=(name,data,extra={})=>({file:{name},result:{format:'png',blob:new Blob([data]),...extra}});
test('ZIP preserves every binary result and Chinese names, resolves duplicates, skips failures',async()=>{
 const items=[item('照片.png',new Uint8Array([0,1,128,255])),item('照片.png','second'),item('照片 (2).png','third'),item('convert.svg','converted',{converted:true}),{...item('failed.png','wrong'),error:true},{file:{name:'waiting.png'}}];
 const progress=[];const {blob,count}=await createResultZip(items,new AbortController().signal,(done,total)=>progress.push([done,total]));
 assert.equal(count,4);assert.equal(blob.type,'application/zip');
 const reader=new ZipReader(new BlobReader(blob),{useWebWorkers:false});
 try{const entries=await reader.getEntries();assert.deepEqual(entries.map(e=>e.filename),['照片.png','重複檔案 2/照片.png','照片 (2).png','convert.png']);
 for(let i=0;i<entries.length;i++)assert.deepEqual(await entries[i].getData(new Uint8ArrayWriter(),{checkSignature:true}),new Uint8Array(await items[i].result.blob.arrayBuffer()));
 }finally{await reader.close();}
 assert.deepEqual(progress,[[0,4],[1,4],[2,4],[3,4],[4,4]]);
});
test('archive names prevent traversal and preserve distinct files across case variants',()=>{
 const names=uniqueArchiveNames(['../CON.png','CON.png','A.png','a.png','a (2).png','...','照片.png','照片.png']);
 assert.equal(new Set(names.map(n=>n.toLowerCase())).size,names.length);
 assert.ok(names.every(n=>!n.split('/').includes('..')));assert.equal(names[1],'_CON.png');assert.equal(names[5],'file');
 assert.equal(resultFilename(item('photo.jpeg','x')),'photo.png');
});
test('ZIP cancellation rejects without returning a partial archive',async()=>{
 const c=new AbortController();await assert.rejects(createResultZip([item('a.png','data'),item('b.png','more')],c.signal,done=>{if(done===1)c.abort();}),{name:'AbortError'});
 await assert.rejects(createResultZip([item('a.png','x')],c.signal),{name:'AbortError'});
});
test('ZIP rejects an empty or entirely failed selection',async()=>{
 await assert.rejects(createResultZip([{...item('failed.png','x'),error:true}],new AbortController().signal),/尚無/);
});

test('same-format results keep exact filenames, including JPEG aliases and uppercase extensions',()=>{
 const decomposed='cafe\u0301.png';assert.equal(uniqueArchiveNames([decomposed])[0],decomposed);
 assert.equal(resultFilename(item('My Photo.JPEG','x',{format:'jpg'})),'My Photo.JPEG');
 assert.equal(resultFilename(item('商品.第一版.PNG','x')),'商品.第一版.PNG');
 assert.equal(resultFilename(item('clip.MOV','x',{format:'webp'})),'clip.webp');
 assert.deepEqual(uniqueArchiveNames(['照片.png','照片.png','照片.png']),['照片.png','重複檔案 2/照片.png','重複檔案 3/照片.png']);
});
