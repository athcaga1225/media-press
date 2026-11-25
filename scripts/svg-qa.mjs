import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
try {
  const page=await browser.newPage({viewport:{width:1440,height:1100}});page.setDefaultTimeout(20000);
  await page.goto('http://127.0.0.1:5174');
  const results=await page.evaluate(async()=>{
    const {convertSvg,parseSvg,svgUrl}=await import('/src/svg.js');
    const signal=new AbortController().signal, report=()=>{};
    async function convert(text,options={}){
      const result=await convertSvg(new File([text],'test.svg',{type:'image/svg+xml'}),{width:'',scale:1,background:'transparent',...options},signal,report);
      const image=await createImageBitmap(result.blob), canvas=new OffscreenCanvas(image.width,image.height),ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);image.close();
      return {width:result.width,height:result.height,mime:result.blob.type,corner:[...ctx.getImageData(0,0,1,1).data],center:[...ctx.getImageData(Math.floor(result.width/2),Math.floor(result.height/2),1,1).data]};
    }
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect x="30" y="15" width="60" height="30" fill="red"/></svg>';
    const transparent=await convert(svg,{width:'240',scale:2});
    const white=await convert(svg,{background:'white'});
    const viewBox=await convert('<svg viewBox="0 0 20 10"><rect width="20" height="10" fill="blue"/></svg>');
    const gradient=await convert('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20"><style>.paint{fill:url(\'#paint\')}</style><defs><linearGradient id="paint"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs><rect class="paint" width="30" height="20"/></svg>');
    const errors={};for(const [name,text,options]of [['html','<html>no SVG</html>'],['malformed','<svg><bad></svg>'],['external','<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.com/test.png"/></svg>'],['foreign','<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>'],['huge',svg,{width:'16384',scale:4}]])try{await convert(text,options);}catch(e){errors[name]=e.message;}
    const safe=parseSvg('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script><rect width="5" height="5"/></svg>').root;
    return {transparent,white,viewBox,gradient,errors,scriptRemoved:!safe.querySelector('script')&&!safe.hasAttribute('onload'),github:svgUrl('https://github.com/lucide-icons/lucide/blob/main/icons/image.svg'),unit:parseSvg('<svg xmlns="http://www.w3.org/2000/svg" width="1in" height="36pt"/>').width};
  });
  assert.deepEqual([results.transparent.width,results.transparent.height],[480,240]);assert.equal(results.transparent.corner[3],0);assert.equal(results.transparent.center[0],255);assert.deepEqual(results.white.corner,[255,255,255,255]);assert.equal(results.viewBox.width,20);assert.equal(results.gradient.center[3],255);assert.equal(Object.keys(results.errors).length,5);assert.equal(results.scriptRemoved,true);assert.equal(results.unit,96);
  const fixture='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40"><circle cx="40" cy="20" r="15" fill="#315fe9"/></svg>';
  await page.locator('#svg-tab').click();await page.locator('#file-input').setInputFiles({name:'sample.svg',mimeType:'image/svg+xml',buffer:Buffer.from(fixture)});await page.locator('#svg-width').fill('160');await page.locator('#svg-scale').selectOption('2');
  await page.locator('#start').click();await page.waitForFunction(()=>document.querySelector('.file-status')?.textContent.includes('已轉檔'));
  assert.match(await page.locator('.file-status').textContent(),/320 × 160/);assert.equal(await page.locator('.download').getAttribute('download'),'sample.png');
  await page.locator('#clear').click();
  await page.route('https://svg-fixture.example/sample.svg',route=>route.fulfill({status:200,contentType:'image/svg+xml',headers:{'access-control-allow-origin':'*'},body:fixture}));
  await page.locator('#svg-url').fill('https://svg-fixture.example/sample.svg');await page.locator('#load-svg-url').click();await page.waitForFunction(()=>document.querySelector('#count').textContent==='1');
  await page.locator('#start').click();await page.waitForFunction(()=>document.querySelector('.file-status')?.textContent.includes('已轉檔'));
  await page.screenshot({path:'.playwright/svg-desktop.png',fullPage:true,animations:'disabled'});
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:'.playwright/svg-mobile.png',fullPage:true,animations:'disabled'});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.locator('#compress-tab').click();assert.equal(await page.locator('#target').isEnabled(),true);assert.equal(await page.locator('#svg-settings').isVisible(),false);
  console.log(JSON.stringify({pass:true,...results},null,2));
}finally{await browser.close();}
