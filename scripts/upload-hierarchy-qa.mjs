import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1340,height:894}});await page.goto(process.env.SITE_URL||'http://127.0.0.1:5174');await page.evaluate(()=>document.fonts.ready);
 const style=selector=>page.locator(selector).evaluate(n=>{const s=getComputedStyle(n);return [s.fontSize,s.fontWeight,s.lineHeight,s.marginBottom,s.color];});
 const label=await style('#compression-method legend');assert.equal(label[0],'14px');
 for(const mode of ['compress','convert','svg']){
  await page.locator('#'+mode+'-tab').click();
  for(const selector of mode==='svg'?['label[for="svg-width"]','label[for="svg-scale"]','label[for="svg-background"]']:mode==='convert'?['#output-label','label[for="target"]']:['label[for="target"]'])assert.deepEqual(await style(selector),label,selector);
  for(const selector of mode==='svg'?['.svg-width-row','#svg-scale','#svg-background']:mode==='convert'?['.size-input']:['.size-input']){
   const box=await page.locator(selector).evaluate(n=>{const s=getComputedStyle(n);return [n.getBoundingClientRect().height,s.borderRadius,s.borderTopColor];});assert.deepEqual(box,[54,'10px','rgb(219, 226, 239)'],selector);
  }
  await page.locator('.workspace').screenshot({path:'.playwright/hierarchy-'+mode+'.png'});
 }
 for(const width of [1340,1000,800]){
  await page.setViewportSize({width,height:700});let baseline,actionY;
  for(const mode of ['compress','convert','svg']){
   await page.locator('#'+mode+'-tab').click();
   const geometry=await page.locator('#dropzone').evaluate(n=>{const s=getComputedStyle(n);return [n.getBoundingClientRect().height,s.display,s.gridTemplateColumns.split(' ')[0],s.borderRadius,s.padding];});
   assert.equal(geometry[0],150);if(baseline)assert.deepEqual(geometry,baseline);baseline=geometry;
   const y=(await page.locator('#start').boundingBox()).y; const summary=await page.locator('.settings-summary').boundingBox(); assert.ok(summary.y+summary.height<=y,'summary must not overlap CTA');if(actionY!==undefined)assert.equal(y,actionY,'primary action must align across modes');actionY=y;
   assert.equal(await page.locator('#dropzone h2').evaluate(n=>getComputedStyle(n).textAlign),'center');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight),700);
  }
 }
 assert.equal(await page.locator('.intro h1').evaluate(n=>getComputedStyle(n).letterSpacing),'1px');
 await page.locator('#psd-tab').click();await page.locator('#psd-panel').waitFor({state:'visible'});assert.equal(await page.locator('#psd-panel input').count(),0);assert.equal(await page.locator('#start').isVisible(),false);
 await page.keyboard.press('Home');assert.equal(await page.locator('#compress-tab').getAttribute('aria-selected'),'true');
 await page.keyboard.press('End');assert.equal(await page.locator('#psd-tab').getAttribute('aria-selected'),'true');
 await page.keyboard.press('ArrowRight');assert.equal(await page.locator('#compress-tab').getAttribute('aria-selected'),'true');
 await page.locator('#svg-tab').click();await page.keyboard.press('Meta');await page.keyboard.up('Meta');assert.equal(await page.locator('#svg-tab').evaluate(n=>getComputedStyle(n).outlineStyle),'none');
 await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('keyboard-navigation')),true);
 await page.keyboard.press('Meta');await page.keyboard.up('Meta');assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('keyboard-navigation')),false);
 await page.locator('#compress-tab').click();await page.keyboard.press('ArrowRight');assert.equal(await page.locator('#convert-tab').evaluate(n=>document.activeElement===n),true);assert.equal(await page.locator('#convert-tab').evaluate(n=>getComputedStyle(n).outlineWidth),'2px');
 for(const width of [390,320]){await page.setViewportSize({width,height:844});for(const mode of ['compress','convert','svg']){await page.locator('#'+mode+'-tab').click();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}}
 console.log('PASS: matching label typography, field geometry, all desktop upload panels, Command focus suppression, keyboard focus and mobile width');
}finally{await browser.close();}
