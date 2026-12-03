import test from 'node:test';
import assert from 'node:assert/strict';
import {inputError,inputLimit,VIDEO_LIMIT,IMAGE_LIMIT} from '../src/limits.js';
test('accepts videos above 100 MB through the inclusive 500 MB boundary',()=>{
  for(const name of ['clip.mp4','clip.MOV']){
    assert.equal(inputLimit(name,'convert'),VIDEO_LIMIT);
    for(const size of [100_000_001,150_000_000,VIDEO_LIMIT])assert.equal(inputError({name,size},'convert'),'');
    assert.match(inputError({name,size:VIDEO_LIMIT+1},'convert'),/500 MB/);
  }
});
test('image and SVG limits remain independent from the video limit',()=>{
  assert.equal(inputLimit('photo.png','compress'),IMAGE_LIMIT);
  assert.match(inputError({name:'photo.png',size:100_000_001},'compress'),/100 MB/);
  assert.equal(inputError({name:'icon.svg',size:5_000_000},'svg'),'');
  assert.match(inputError({name:'icon.svg',size:5_000_001},'svg'),/5 MB/);
  assert.match(inputError({name:'empty.mp4',size:0},'compress'),/空白/);
});
