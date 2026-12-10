import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/settings.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('all four modes share one fixed-height CTA track', () => {
  const controls = [...css.matchAll(/\.workspace \.settings \.settings-controls\{([^}]+)\}/g)];
  assert.equal(controls.length, 1, 'single canonical controls rule');
  assert.match(controls[0][1], /height:292px/);
  assert.match(controls[0][1], /min-height:292px/);
  assert.equal((css.match(/--setting-track/g) || []).length, 0);
  assert.equal((css.match(/\.workspace \.settings \.process-group\{/g) || []).length, 1);
  assert.match(html, /id="settings-form"/);
  assert.match(html, /id="psd-start"/);
});

test('explanation remains in document flow and no obsolete overlay rules remain', () => {
  assert.doesNotMatch(css, /\.settings-controls>\.mode-summary/);
  assert.doesNotMatch(css, /\.settings-details\[open\]/);
  assert.match(css, /\.workspace \.settings \.settings-controls>\.settings-summary\{position:static/);
  assert.equal((css.match(/!important/g) || []).length, 3, 'only reduced-motion safeguards');
});
