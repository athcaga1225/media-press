import test from 'node:test';
import assert from 'node:assert/strict';
import { svgUrl, svgDimensions } from '../src/svg.js';
const root = attrs => ({ getAttribute: key => attrs[key] ?? null });
test('SVG URL accepts public HTTPS links and normalizes GitHub file pages',()=>{
  assert.equal(svgUrl(' https://github.com/acme/icons/blob/main/test.svg#x '),'https://raw.githubusercontent.com/acme/icons/main/test.svg');
  assert.equal(svgUrl('https://example.com/icon?id=3'),'https://example.com/icon?id=3');
  for(const url of ['javascript:alert(1)','file:///tmp/a.svg','http://example.com/x.svg','https://user:password@example.com/x.svg','not a URL'])assert.throws(()=>svgUrl(url));
});
test('SVG dimensions use physical units and preserve viewBox aspect ratio',()=>{
  assert.deepEqual(svgDimensions(root({width:'1in',height:'36pt'})),{width:96,height:48,validBox:false});
  assert.deepEqual(svgDimensions(root({width:'200',viewBox:'-10 -5 100 50'})),{width:200,height:100,validBox:true});
  assert.deepEqual(svgDimensions(root({width:'100%',height:'100%',viewBox:'0,0,80,40'})),{width:80,height:40,validBox:true});
});
