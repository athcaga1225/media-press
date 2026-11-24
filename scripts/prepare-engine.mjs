import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
await mkdir('public/engine', { recursive: true });
await copyFile('node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.js', 'public/engine/ffmpeg-core.js');
const wasm = await readFile('node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.wasm');
const zipped = gzipSync(wasm, { level: 9 });
await writeFile('public/engine/ffmpeg-core.wasm.bin', zipped);
console.log(`Engine packaged: ${(zipped.length / 1000000).toFixed(1)} MB`);
