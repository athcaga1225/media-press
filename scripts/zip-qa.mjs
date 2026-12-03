import { chromium } from 'playwright';
import {readFile} from 'node:fs/promises';
import {ZipReader,BlobReader,Uint8ArrayWriter} from '@zip.js/zip.js';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1100},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.SITE_URL||'http://127.0.0.1:5174');await page.evaluate(()=>document.fonts.ready);
 assert.equal(await page.locator('#batch-download').isVisible(),false);
 const data=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=20;c.getContext('2d').fillRect(0,0,20,20);return c.toDataURL('image/png').split(',')[1];}),'base64');
 const files=Array.from({length:25},(_,i)=>({name:i<2?'照片.png':`photo-${i}.png`,mimeType:'image/png',buffer:data}));
 files.push({name:'broken.png',mimeType:'image/png',buffer:Buffer.alloc(2000)});
 await page.locator('#file-input').setInputFiles(files);await page.locator('#target').fill('1');
 await page.locator('#start').click();await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('處理完成：25 / 26'));
 assert.equal(await page.locator('.download').first().getAttribute('download'),'照片.png');
 assert.equal(await page.locator('#download-zip').textContent(),'全部下載 ZIP（25）');
 await page.evaluate(()=>{document.querySelector('#download-zip').click();document.querySelector('#cancel').click();});
 await page.waitForFunction(()=>document.querySelector('#zip-status').textContent.includes('已取消打包'));
 assert.equal(await page.locator('#download-zip').isEnabled(),true);
 assert.equal(await page.locator('.download').count(),25);
 const downloadPromise=page.waitForEvent('download');await page.locator('#download-zip').click();const download=await downloadPromise;
 assert.equal(download.suggestedFilename(),'media-press-results.zip');const bytes=await readFile(await download.path());
 const reader=new ZipReader(new BlobReader(new Blob([bytes])),{useWebWorkers:false});try{const entries=await reader.getEntries();assert.equal(entries.length,25);assert.equal(entries[0].filename,'照片.png');assert.equal(entries[1].filename,'重複檔案 2/照片.png');for(const e of entries)assert.deepEqual(Buffer.from(await e.getData(new Uint8ArrayWriter(),{checkSignature:true})),data);}finally{await reader.close();}
 await page.waitForFunction(()=>document.querySelector('#zip-status').textContent.includes('已打包 25'));
 assert.equal(await page.locator('.download').count(),25);assert.equal(await page.locator('#download-zip').isEnabled(),true);
 await page.locator('.work-area').screenshot({path:'.playwright/zip-desktop.png',animations:'disabled'});
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.locator('.work-area').screenshot({path:'.playwright/zip-mobile.png',animations:'disabled'});
 // Removing the results must remove the bulk download action as well.
 await page.locator('#clear').click();assert.equal(await page.locator('#batch-download').isVisible(),false);
 await page.locator('#svg-tab').click();await page.locator('#file-input').setInputFiles([{name:'icon.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10" fill="blue"/></svg>')}]);await page.locator('#start').click();await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('處理完成'));
 const svgDownload=page.waitForEvent('download');await page.locator('#download-zip').click();await svgDownload;
 assert.deepEqual(errors,[]);console.log('PASS: 25-file ZIP download, exact bytes and CRC, Chinese duplicate names, failed file excluded, SVG download, mobile layout');
}finally{await browser.close();}
