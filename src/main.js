import './style.css';
import { createIcons, Minimize2, ShieldCheck, CircleHelp, Files, Plus, FolderOpen, Image, LockKeyhole, SlidersHorizontal, Scan, Film, Check, Info, Repeat2, X, Play } from 'lucide';
import { processMedia, stopEngine } from './engine.js';
import { formatBytes, targetBytes } from './search.js';
const icons = { Minimize2, ShieldCheck, CircleHelp, Files, Plus, FolderOpen, Image, LockKeyhole, SlidersHorizontal, Scan, Film, Check, Info, Repeat2, X, Play };
const $ = s => document.querySelector(s);
let files = [], mode = 'compress', busy = false, controller;
const extensions = { compress: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4'], convert: ['mp4', 'mov'] };
function icon(name) { const i = document.createElement('i'); i.dataset.lucide = name; return i; }
function message(text) { $('#message').textContent = text; }
function refreshIcons() { createIcons({ icons }); }
function sync() {
  $('#count').textContent = files.length;
  $('#start').disabled = busy || !files.length;
  $('#clear').disabled = busy || !files.length;
  $('#choose').disabled = busy;
  $('#cancel').hidden = !busy;
  for (const node of document.querySelectorAll('[data-mode],#target,#unit,#output,[data-size]')) node.disabled = busy;
  $('#start span').textContent = busy ? '正在處理…' : mode === 'compress' ? '開始壓縮' : '開始轉檔';
}
function release(item) { URL.revokeObjectURL(item.url); if (item.resultUrl) URL.revokeObjectURL(item.resultUrl); }
function setMode(next) {
  if (busy || next === mode) return;
  mode = next;
  files.forEach(release); files = [];
  document.querySelectorAll('[data-mode]').forEach(b => { b.classList.toggle('active', b.dataset.mode === mode); if (b.getAttribute('role') === 'tab') b.setAttribute('aria-selected', String(b.dataset.mode === mode)); });
  const select = $('#output'); select.value = mode === 'compress' ? 'original' : 'webp';
  select.querySelector('[value="original"]').hidden = mode === 'convert';
  select.disabled = mode === 'compress';
  $('#output-field').hidden = mode === 'compress';
  $('#output-note').textContent = mode === 'compress' ? '各檔案保留原始格式。' : '動畫保留完整片長與影格率，輸出不含音訊。';
  $('#file-input').accept = extensions[mode].map(e => '.' + e).join(',');
  $('#accepted').replaceChildren(document.createTextNode(mode === 'compress' ? 'JPG · PNG · WebP · GIF · MP4 ' : 'MP4 · MOV '));
  const limit = document.createElement('span'); limit.textContent = '單檔上限 100 MB'; $('#accepted').append(limit);
  message(''); render();
}
function render() {
  const queue = $('#queue'); queue.replaceChildren();
  if (!files.length) {
    const empty = document.createElement('div'); empty.className = 'empty';
    empty.append(icon('image')); const p = document.createElement('p'); p.textContent = '你的檔案會顯示在這裡';
    const span = document.createElement('span'); span.textContent = '加入檔案後，即可預覽壓縮結果'; p.append(span); empty.append(p); queue.append(empty);
  }
  for (const item of files) {
    const row = document.createElement('article'); row.className = 'file-row' + (item.processing ? ' processing' : '');
    const isVideo = /\.(mp4|mov)$/i.test(item.file.name);
    const thumb = document.createElement(isVideo ? 'video' : 'img'); thumb.className = 'thumbnail'; thumb.src = item.url;
    if (!isVideo) thumb.alt = ''; else { thumb.muted = true; thumb.preload = 'metadata'; }
    const body = document.createElement('div'); body.className = 'file-details';
    const name = document.createElement('p'); name.className = 'file-name'; name.textContent = item.file.name; name.title = item.file.name;
    const meta = document.createElement('p'); meta.className = 'file-meta'; meta.textContent = `${formatBytes(item.file.size)} · ${item.file.name.split('.').pop().toUpperCase()}`;
    const status = document.createElement('p'); status.className = 'file-status ' + (item.error ? 'error' : item.result ? item.result.met ? 'success' : 'warning' : ''); status.textContent = item.status || '準備就緒'; status.dataset.id = item.id;
    body.append(name, meta, status);
    if (item.processing) { const progress = document.createElement('progress'); progress.setAttribute('aria-label', '編碼處理中'); body.append(progress); }
    if (item.result) {
      const details = document.createElement('details'); const summary = document.createElement('summary'); summary.textContent = '預覽輸出'; details.append(summary);
      const preview = document.createElement(item.result.format === 'mp4' ? 'video' : 'img'); preview.className = 'result-preview';
      if (item.result.format === 'mp4') { preview.controls = true; preview.preload = 'metadata'; } else preview.alt = '處理後的媒體';
      details.addEventListener('toggle', () => { if (details.open && !preview.src) preview.src = item.resultUrl; });
      details.append(preview); body.append(details);
    }
    const actions = document.createElement('div'); actions.className = 'row-actions';
    if (item.result) {
      const download = document.createElement('a'); download.className = 'download'; download.href = item.resultUrl;
      download.download = item.file.name.replace(/\.[^.]+$/, '') + '-small.' + item.result.format; download.textContent = '下載'; actions.append(download);
    }
    const remove = document.createElement('button'); remove.className = 'icon-button'; remove.type = 'button'; remove.setAttribute('aria-label', '移除 ' + item.file.name); remove.disabled = busy; remove.append(icon('x'));
    remove.onclick = () => { release(item); files = files.filter(f => f !== item); render(); };
    actions.append(remove); row.append(thumb, body, actions); queue.append(row);
  }
  sync(); refreshIcons();
}
function addFiles(incoming) {
  if (busy) return;
  const errors = [];
  for (const file of incoming) {
    const extension = file.name.split('.').pop().toLowerCase();
    if (!extensions[mode].includes(extension)) { errors.push(`${file.name}：此模式不支援該格式。`); continue; }
    if (!file.size || file.size > 100000000) { errors.push(`${file.name}：請選擇非空白且小於 100 MB 的檔案。`); continue; }
    if (files.length >= 10) { errors.push('一次最多處理 10 個檔案。'); break; }
    files.push({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) });
  }
  message(errors.join(' ')); render(); $('#file-input').value = '';
}
$('#choose').onclick = () => $('#file-input').click();
$('#file-input').onchange = e => addFiles(e.target.files);
for (const b of document.querySelectorAll('[data-mode]')) b.onclick = () => setMode(b.dataset.mode);
const drop = $('#dropzone');
for (const event of ['dragover', 'dragenter']) drop.addEventListener(event, e => { e.preventDefault(); if (!busy) drop.classList.add('dragging'); });
for (const event of ['dragleave', 'drop']) drop.addEventListener(event, e => { e.preventDefault(); drop.classList.remove('dragging'); });
drop.addEventListener('drop', e => addFiles(e.dataTransfer.files));
$('#clear').onclick = () => { files.forEach(release); files = []; message(''); render(); };
for (const b of document.querySelectorAll('[data-size]')) b.onclick = () => { $('#unit').value = '1000'; $('#target').value = b.dataset.size; updatePresets(); };
function updatePresets() { document.querySelectorAll('[data-size]').forEach(b => b.classList.toggle('selected', Number(b.dataset.size) === Number($('#target').value) * Number($('#unit').value) / 1000)); }
$('#target').oninput = $('#unit').onchange = updatePresets;
$('#cancel').onclick = () => { controller?.abort(); stopEngine(); message('處理已停止；已完成的結果仍可下載。'); };
$('#settings-form').onsubmit = async e => {
  e.preventDefault(); if (busy || !files.length) return;
  let target; try { target = targetBytes($('#target').value, $('#unit').value); } catch (e) { message(e.message); return; }
  const output = mode === 'compress' ? 'original' : $('#output').value;
  busy = true; controller = new AbortController(); const signal = controller.signal;
  let completed = 0;
  message('處理期間請保持頁面開啟。'); render();
  try {
    for (const item of files) {
      if (signal.aborted) break;
      if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
      item.result = null; item.resultUrl = null; item.error = false; item.processing = true; item.status = '正在準備…'; render();
      try {
        const result = await processMedia(item.file, output, target, signal, text => { item.status = text; const node = [...document.querySelectorAll('.file-status')].find(n => n.dataset.id === item.id); if (node) node.textContent = text; });
        if (signal.aborted) throw new DOMException('已停止', 'AbortError');
        item.result = result; item.resultUrl = URL.createObjectURL(result.blob);
        const reduction = Math.round((1 - result.size / item.file.size) * 100);
        item.status = `${result.met ? '已達標' : '未達標'} · ${formatBytes(result.size)} / 目標 ${formatBytes(target)}${reduction > 0 ? ` · 減少 ${reduction}%` : ''}${result.unchanged ? ' · 保留原檔' : ''}${result.lossless ? ' · 無損編碼' : ''}${!result.met ? '。本次保留尺寸與影格率的設定未能達標。' : ''}`;
        completed++;
      } catch (error) {
        item.error = true;
        item.status = signal.aborted ? '已停止，可重新開始。' : error.message || '處理失敗，請換個檔案再試。';
      } finally { item.processing = false; render(); }
    }
    if (!signal.aborted) message(`處理完成：${completed} 個檔案產生結果。下載前請確認各檔案是否達標。`);
  } finally { busy = false; render(); }
};
// Keyboard navigation between tool tabs follows the WAI tabs pattern.
$('.tool-tabs').addEventListener('keydown', e => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || busy) return;
  e.preventDefault(); const next = e.key === 'Home' ? 'compress' : e.key === 'End' ? 'convert' : mode === 'compress' ? 'convert' : 'compress';
  setMode(next); document.getElementById(next + '-tab').focus();
});
$('#output-field').hidden = true;
render();
