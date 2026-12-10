import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const port = 4173;
const url = `http://127.0.0.1:${port}/media-press/`;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--base', '/media-press/'], { stdio: ['ignore','pipe','pipe'] });
let serverLog = '';
server.stdout.on('data', chunk => { serverLog += chunk; });
server.stderr.on('data', chunk => { serverLog += chunk; });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function ready() {
  for (let n = 0; n < 60; n++) {
    if (server.exitCode !== null) throw Error('Preview exited: ' + serverLog.slice(-2000));
    try { const response = await fetch(url); if (response.ok) return; } catch {}
    await delay(500);
  }
  throw Error('Preview not ready: ' + serverLog.slice(-2000));
}
async function bounds(page, selector) {
  const rect = await page.locator(selector).boundingBox();
  assert.ok(rect, selector + ' is not visible');
  return rect;
}
const modes = [
  ['compress', '#start'],
  ['convert', '#start'],
  ['svg', '#start'],
  ['psd', '#psd-start']
];
let browser;
try {
  await ready();
  const indexResponse = await fetch(url);
  const documentHTML = await indexResponse.text();
  const scriptPath = documentHTML.match(/<script[^>]+src="([^"]+)"/)?.[1];
  if (!scriptPath) throw Error('Built index has no entry module');
  const moduleResponse = await fetch(new URL(scriptPath, url));
  const moduleType = moduleResponse.headers.get('content-type') || '';
  const moduleText = await moduleResponse.text();
  process.stdout.write('Preview entry: ' + JSON.stringify({ scriptPath, status: moduleResponse.status, type: moduleType, bytes: moduleText.length }) + '\\n');
  if (!moduleResponse.ok || !moduleType.includes('javascript')) throw Error('Preview JS asset not served as JavaScript');
  browser = await chromium.launch({ headless: true });
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 320, height: 700 }]) {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(6000);
    const runtimeErrors = [];
    const failedRequests = [];
    page.on('pageerror', error => runtimeErrors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') runtimeErrors.push('console: ' + message.text()); });
    page.on('requestfailed', request => failedRequests.push(request.url() + ': ' + request.failure()?.errorText));
    await page.goto(url, { waitUntil: 'load' });
    await page.locator('#compress-tab').waitFor();
    // Initial HTML renders before Vite's module and event handlers are ready.
    await page.waitForFunction(() => Boolean(document.querySelector('#dropzone .upload-icon svg')), null, { timeout: 5000 }).catch(async () => {
      const scripts = await page.locator('script[src]').evaluateAll(nodes => nodes.map(n => n.src));
      throw Error('Client did not start: ' + JSON.stringify({ scripts, runtimeErrors, failedRequests }));
    });
    assert.equal(await page.locator('.intro-aside').isVisible(), false, 'Outdated introduction must stay hidden');
    const hero = await page.locator('.intro h1').evaluate(el => {
      const range = document.createRange(); range.selectNodeContents(el);
      const rects = [...range.getClientRects()].filter(r => r.width > 0);
      return { lineBreak: getComputedStyle(el.querySelector('br')).display, spread: Math.max(...rects.map(r=>r.top))-Math.min(...rects.map(r=>r.top)), width: el.clientWidth, scrollWidth: el.scrollWidth };
    });
    assert.equal(hero.lineBreak, 'none');
    assert.ok(hero.spread < 3 && hero.scrollWidth <= hero.width + 2, 'Hero must fit on one line: '+JSON.stringify(hero));
    const baseline = [];
    for (const [mode, selector] of modes) {
      process.stdout.write('Checking ' + JSON.stringify({ viewport, mode }) + '\\n');
      await page.locator(`[data-mode="${mode}"]`).click();
      assert.equal(await page.locator(`[data-mode="${mode}"]`).getAttribute('aria-selected'), 'true', `${mode} did not activate at ${viewport.width}x${viewport.height}`);
      const button = await bounds(page, selector);
      const sidebar = await bounds(page, mode === 'psd' ? '.psd-sidebar' : '.work-sidebar:not(.psd-sidebar)');
      assert.ok(button.x >= sidebar.x - 2 && button.x + button.width <= sidebar.x + sidebar.width + 2, `${mode} CTA horizontal overflow at ${viewport.width}x${viewport.height}`);
      assert.ok(button.y + button.height <= sidebar.y + sidebar.height + 2, `${mode} CTA vertical overflow at ${viewport.width}x${viewport.height}`);
      if (viewport.width > 720) baseline.push({ mode, y: button.y });
      const details = page.locator(mode === 'psd' ? '#psd-processing-help-title' : '#processing-help-title');
      assert.ok(await details.isVisible(), mode + ' help trigger hidden');
      await details.click();
      assert.equal(await page.locator(mode === 'psd' ? '.psd-sidebar .settings-details' : '.work-sidebar:not(.psd-sidebar) .settings-details').getAttribute('open'), '');
      await page.locator('[data-mode="compress"]').click();
      if (mode === 'psd') {
        // Re-enter PSD to verify both the mode state and unit controls.
        await page.locator('#psd-tab').click();
        for (const unit of ['cm','px','percent']) {
          await page.locator(`[data-psd-unit="${unit}"] + span`).click();
          assert.equal(await page.locator(`[data-psd-unit="${unit}"]`).isChecked(), true);
          if (viewport.width > 720) {
            const next = await bounds(page, '#psd-start');
            assert.ok(Math.abs(next.y - button.y) < 3, `PSD unit ${unit} moved CTA at ${viewport.width}x${viewport.height}`);
          }
        }
      }
    }
    if (viewport.width > 720) {
      const heights = baseline.map(entry => entry.y);
      assert.ok(Math.max(...heights) - Math.min(...heights) < 3, 'CTA positions differ across modes: ' + JSON.stringify(baseline));
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 2, `Horizontal page overflow ${overflow}px at ${viewport.width}x${viewport.height}`);
    assert.deepEqual(runtimeErrors, [], `Runtime errors at ${viewport.width}x${viewport.height}`);
    await page.close();
  }
  process.stdout.write('Browser smoke: all four modes, fixed CTA, PSD units, help and viewport checks passed.\\n');
} finally {
  await browser?.close();
  server.kill('SIGTERM');
  server.stdout.destroy();
  server.stderr.destroy();
}
