import subsetFont from 'subset-font';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
await mkdir('public/fonts', { recursive: true });
await mkdir('assets/fonts', { recursive: true });
const manifest = JSON.parse(await readFile('assets/fonts/sources.json', 'utf8'));
const sources = await Promise.all(['index.html','src/main.js','src/engine.js','src/search.js','src/gif-optimizer.js','src/svg.js','src/limits.js','src/archive.js','src/elapsed.js','src/heic.js','src/still-encode.js','src/image-worker.js','src/engine-cache.js','src/image-output.js','src/psd-ui.js','src/psd-engine.js'].map(p=>readFile(p,'utf8')));
const text = [...new Set(Array.from(sources.join('') + Array.from({length:95},(_,i)=>String.fromCharCode(i+32)).join('')))].join('');
for(const weight of ['regular','semibold']){
  const path = `assets/fonts/noto-tc-${weight}.ttf`, source = manifest[weight];
  let input;
  try { input = await readFile(path); }
  catch(error) {
    if(error.code !== 'ENOENT') throw error;
    console.log(`Downloading Noto Sans TC ${weight}…`);
    const response = await fetch(source.url, { signal: AbortSignal.timeout(60000) });
    if(!response.ok) throw new Error(`Font download failed: HTTP ${response.status}`);
    input = Buffer.from(await response.arrayBuffer());
    if(createHash('sha256').update(input).digest('hex') !== source.sha256) throw new Error('Downloaded font checksum mismatch');
    await writeFile(path, input);
  }
  if(createHash('sha256').update(input).digest('hex') !== source.sha256) throw new Error(`Font cache checksum mismatch: ${weight}`);
  const subset=await subsetFont(input,text,{targetFormat:'woff2'});
  await writeFile(`public/fonts/press-${weight}.woff2`,subset);
  console.log(`${weight}: ${Math.round(subset.length/1000)} KB`);
}
