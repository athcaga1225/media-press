import test from 'node:test';
import assert from 'node:assert/strict';
import { gifTimeline } from '../src/gif-optimizer.js';
function gif(delays) {
  const header = [...new TextEncoder().encode('GIF89a'),1,0,1,0,128,0,0,0,0,0,255,255,255];
  const comment = [0x21,0xfe,2,0x2c,0x3b,0]; // Pixel/extension payloads may contain block markers.
  const frames=delays.flatMap(delay=>[0x21,0xf9,4,1,delay&255,delay>>8,0,0,0x2c,0,0,0,0,1,0,1,0,0,2,2,0x44,1,0]);
  return new Uint8Array([...header,...comment,...frames,0x3b]);
}
test('reads variable GIF delays and skips marker-like bytes inside extensions',()=>{
  const result=gifTimeline(gif([10,25,5]));
  assert.deepEqual({width:result.width,height:result.height,duration:result.duration},{width:1,height:1,duration:400});
  assert.deepEqual(result.frames,[{start:0,duration:100},{start:100,duration:250},{start:350,duration:50}]);
});
test('rejects empty, truncated and zero-sized GIFs',()=>{
  const bytes=gif([10]);
  assert.throws(()=>gifTimeline(bytes.slice(0,-1)));
  assert.throws(()=>gifTimeline(bytes.slice(0,25)));
  assert.throws(()=>gifTimeline(gif([])));
  bytes[6]=0;assert.throws(()=>gifTimeline(bytes));
});
