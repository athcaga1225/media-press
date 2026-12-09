import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1340,height:894}});
 await page.goto(process.env.SITE_URL||'http://127.0.0.1:5174');await page.evaluate(()=>document.fonts.ready);
 for(const mode of ['compress','convert','svg']){
  await page.locator('#'+mode+'-tab').click();
  const selectors=mode==='svg'?['#svg-width','#svg-scale','#svg-background']:mode==='convert'?['#target','#unit','#output']:['#target','#unit'];
  for(const selector of selectors)assert.equal(await page.locator(selector).evaluate(n=>getComputedStyle(n).fontSize),'16px',selector);
 }
 for(const [width,height] of [[1340,894],[1000,700],[800,700]]){
  await page.setViewportSize({width,height});
  const geometry=await page.evaluate(()=>{const body=document.querySelector('.workspace-body'),area=document.querySelector('.work-area').getBoundingClientRect();return {scroll:body.scrollHeight-body.clientHeight,inside:['#svg-url','#load-svg-url','#svg-url-hint'].every(s=>{const r=document.querySelector(s).getBoundingClientRect();return r.top>=area.top&&r.bottom<=area.bottom;}),height:document.documentElement.scrollHeight};});
  assert.ok(geometry.scroll<=1);assert.equal(geometry.inside,true);assert.equal(geometry.height,height);
 }
 await page.locator('#svg-url').fill('https://example.com/image.svg');
 let pickers=0;page.on('filechooser',()=>pickers++);await page.locator('#svg-url').click();assert.equal(pickers,0);
 const picker=page.waitForEvent('filechooser');await page.locator('#dropzone').click({position:{x:8,y:8}});await picker;assert.equal(pickers,1);
 await page.setViewportSize({width:1340,height:894});await page.screenshot({path:'.playwright/fields-svg-desktop.png'});
 console.log('PASS: all three field scales, SVG URL visible without source scrollbar at three desktop sizes, URL interaction and whole upload picker');
}finally{await browser.close();}
