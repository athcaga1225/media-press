import './style.css';
import './settings.css';
import './psd.css';
import {psdBusy} from './psd-ui.js';
import { createIcons, Minimize2, ShieldCheck, CircleHelp, Files, Plus, FolderOpen, Image, LockKeyhole, SlidersHorizontal, Scan, Film, Check, Info, Repeat2, X, Play, ChevronDown, Upload, SquareCheck, Layers, Download, ZoomIn } from 'lucide';
import { processMedia, stopEngine, canRunInParallel } from './engine.js';
import { createImagePool, imagePoolSize } from './psd-pool.js';
import { formatBytes, targetBytes } from './search.js';
import { convertSvg, loadSvgUrl } from './svg.js';
import { resultFilename, createResultZip } from './archive.js';
import { inputError, isVideoFile, LARGE_VIDEO } from './limits.js';
const icons = { Minimize2, ShieldCheck, CircleHelp, Files, Plus, FolderOpen, Image, LockKeyhole, SlidersHorizontal, Scan, Film, Check, Info, Repeat2, X, Play, ChevronDown, Upload, SquareCheck, Layers, Download, ZoomIn };
const $ = s => document.querySelector(s);
let files = [], mode = 'compress', busy = false, packing = false, controller;
const modeFiles = new Map();const modeSettings = loadSettings();const active=new Set();let removeAfterStop=null;
const settingIds=['target','unit','compression-level','svg-width','svg-scale','svg-background','output','image-output','image-size'];
const saveMode=()=>{if(mode==='psd')return;modeFiles.set(mode,files);modeSettings.set(mode,{values:Object.fromEntries(settingIds.map(id=>[id,$('#'+id).value])),method:document.querySelector('[name="compression-method"]:checked').value})};
const restoreMode=()=>{let saved=modeSettings.get(mode);if(!saved)return;for(const [id,v] of Object.entries(saved.values))$('#'+id).value=v;for(const n of document.querySelectorAll('[name="compression-method"]'))n.checked=n.value===saved.method;updatePresets()};
const rememberSettings=()=>{if(mode==='psd')return;saveMode();storeSettings(modeSettings)};
import {elapsedText} from './elapsed.js';
import { isHeicFile } from './heic.js';
import { imageOutput } from './image-output.js';
import { loadSettings, storeSettings, loadAutoDownload, storeAutoDownload } from './saved-settings.js';
const PAGE_TITLE = document.title, IMAGE_OUTPUT_NOTE = document.querySelector('#output-note').textContent;
let batch = null; // { done, total } while a run is active.
const batchIndex = () => Math.min(batch.total, batch.done + 1);
// Fingerprint of the settings that affect output, so finished files are not re-encoded needlessly.
const settingsKey = () => JSON.stringify(mode === 'svg' ? ['svg-width', 'svg-scale', 'svg-background'].map(id => $('#' + id).value)
  : unrestricted() ? ['auto', $('#compression-level').value, $('#image-output').value, $('#image-size').value]
  : [mode === 'compress' ? $('#image-output').value + '/' + $('#image-size').value : $('#output').value, Number($('#target').value) * Number($('#unit').value)]);
const pendingFiles = () => { const key = settingsKey(); return files.filter(item => !item.result || item.error || item.settingsKey !== key); };
const extensions = { compress: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'gif', 'mp4'], convert: ['mp4', 'mov'], svg: ['svg'] };
const unrestricted = () => mode === 'compress' && document.querySelector('[name="compression-method"]:checked').value === 'auto';
const acceptedExtensions = () => unrestricted() ? extensions.compress.filter(e => e !== 'mp4') : extensions[mode];
function icon(name) { const i = document.createElement('i'); i.dataset.lucide = name; return i; }
function message(text) { $('#message').textContent = text; }
function fileFeedback(text, error = false) { const node = $('#file-feedback'); node.hidden = !text; node.textContent = text; node.classList.toggle('error', error); node.setAttribute('role', error ? 'alert' : 'status'); }
function refreshIcons() { createIcons({ icons }); }
function sync() {
  $('#count').textContent = files.length;
  $('#dropzone').classList.toggle('has-files',!!files.length);
  $('#choose').textContent='點擊選擇';
  const ready = files.filter(item => item.result?.blob && !item.error).length;
  $('#preserve-note').textContent=$('.preserve span').textContent=mode==='compress'&&$('#image-size').value!=='0'?`圖片最長邊超過 ${$('#image-size').value} px 時等比例縮小，不會放大。影片與動態圖片保留原始尺寸。`:unrestricted()?'依壓縮程度調整畫質，保留原始尺寸':'保留原始尺寸、影格率與完整片長';
  $('#download-zip').hidden = !ready;
  $('#download-zip').disabled = busy || !ready;
  $('#download-zip').textContent = packing ? '正在打包…' : `全部下載 ZIP (${ready})`;
  const incompatible = unrestricted() && files.some(item => isVideoFile(item.file.name));
  $('#start').disabled = busy || !files.length || incompatible;
  $('#clear').disabled = busy || !files.length;
  $('#choose').disabled = busy;
  $('#dropzone').classList.toggle('is-busy', busy);
  $('#cancel').hidden = !busy || (!packing&&!!active.size);
  $('#ready-hint').hidden = !incompatible;
  $('#ready-hint').textContent = incompatible ? '清單含影片，請移除影片或切回「指定大小」。' : busy ? '處理中，可隨時停止' : !files.length ? '請先加入檔案' : `將處理 ${files.length} 個檔案`;
  for (const node of document.querySelectorAll('[data-mode],#svg-url,#load-svg-url')) node.disabled = busy;
  for (const node of document.querySelectorAll('#target,#unit,[data-size]')) node.disabled = busy || mode === 'svg' || unrestricted();
  for (const node of document.querySelectorAll('[name="compression-method"]')) node.disabled = busy;
  $('#compression-level').disabled = busy || !unrestricted();
  for (const node of document.querySelectorAll('#svg-width,#svg-scale,#svg-background')) node.disabled = busy || mode !== 'svg';
  $('#output').disabled = busy || mode !== 'convert';
  $('#image-output').disabled = $('#image-size').disabled = busy || mode !== 'compress';
  document.querySelectorAll('[name="video-output"]').forEach(node => { node.disabled = busy || mode !== 'convert'; node.checked = node.value === $('#output').value; });
  $('#start-summary').textContent = mode === 'svg' ? `PNG · ${$('#svg-scale').value}x` : unrestricted() ? $('#compression-level').selectedOptions[0].textContent : `${mode === 'convert' ? ($('#output').value === 'gif' ? 'GIF' : 'WebP') + ' · ' : ''}目標 ${$('#target').value || '—'} ${$('#unit').selectedOptions[0].textContent}`;
  if (mode === 'compress' && $('#image-output').value !== 'original') $('#start-summary').textContent += ` · 轉成 ${$('#image-output').selectedOptions[0].textContent}`;
  if (mode === 'compress' && $('#image-size').value !== '0') $('#start-summary').textContent += ` · ${$('#image-size').selectedOptions[0].textContent}`;
  $('#start').classList.toggle('is-empty', !files.length && !busy && !packing);
  $('#start span').textContent = packing ? '正在打包…' : busy ? (batch?.total > 1 ? `處理中 ${batchIndex()} / ${batch.total}` : '處理中…') : !files.length ? '請先加入檔案' : !pendingFiles().length ? '重新處理' : mode === 'compress' ? '開始壓縮' : mode === 'svg' ? '轉成 PNG' : '開始轉檔';
}
function updateCompressionSettings() {
  const automatic = unrestricted();
  $('#compression-method').hidden = $('#image-output-field').hidden = mode !== 'compress';
  $('#quality-settings').hidden = !automatic;
  $('#compression-fields').hidden = mode === 'svg';
  $('#compression-target').hidden = mode === 'svg' || automatic;
  $('#target-help').hidden = mode === 'svg' || automatic;
  $('#file-input').accept = acceptedExtensions().map(e => '.' + e).join(',');
  $('#accepted').replaceChildren(document.createTextNode(mode === 'svg' ? 'SVG → PNG ' : mode === 'convert' ? 'MP4 · MOV ' : automatic ? 'JPG · PNG · WebP · HEIC · GIF ' : 'JPG · PNG · WebP · HEIC · GIF · MP4 '));
  const limit = document.createElement('span'); limit.textContent = mode === 'svg' ? '單檔上限 5 MB' : automatic ? '圖片單檔上限 100 MB' : mode === 'convert' ? '影片單檔上限 500 MB' : '影片 500 MB／圖片 100 MB'; $('#accepted').append(limit);
  $('.notice p').replaceChildren(document.createTextNode(mode === 'svg' ? '依指定尺寸輸出 PNG' : automatic ? '不設定輸出檔案大小上限' : '無法符合目標大小時'));
  const note = document.createElement('span'); note.textContent = mode === 'svg' ? 'PNG 採無損編碼。SVG 單檔上限 5 MB。' : automatic ? '依選擇的壓縮程度處理；同格式的結果若較大，會保留原檔。PNG／GIF 採無損最佳化。' : '會標示「未達標」，並提供本次最小的處理結果下載。'; $('.notice p').append(note);
  sync();
}
function release(item) { URL.revokeObjectURL(item.url); if (item.resultUrl) URL.revokeObjectURL(item.resultUrl); }
function fadeSettings(){if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;const n=document.querySelector(mode==='psd'?'.psd-sidebar .settings-controls':'.work-sidebar:not(.psd-sidebar) .settings-controls');if(!n)return;n.classList.remove('setting-state-in');void n.offsetWidth;n.classList.add('setting-state-in');n.addEventListener('animationend',()=>n.classList.remove('setting-state-in'),{once:true})}
function setMode(next,animate=true) {
  if (busy || psdBusy() || next === mode) return;
  saveMode();mode = next; fileFeedback('');
  $('.workspace').classList.toggle('psd-mode', mode === 'psd');
  $('#psd-panel').hidden = mode !== 'psd';
  $('#upload-prompt').textContent = mode === 'svg' ? '拖曳SVG至此，或' : mode === 'convert' ? '拖曳影片至此，或' : '拖曳檔案至此，或';
  files = modeFiles.get(next)||[];
  document.querySelectorAll('[data-mode]').forEach(b => { b.classList.toggle('active', b.dataset.mode === mode); if (b.getAttribute('role') === 'tab') { b.setAttribute('aria-selected', String(b.dataset.mode === mode)); b.tabIndex = b.dataset.mode === mode ? 0 : -1; } });
  if (mode === 'psd') { $('.workspace').classList.remove('svg-mode','convert-mode'); if(animate)fadeSettings(); return; }
  if (mode === 'compress' || mode === 'convert') {
    $('#unit').value = '1000';
    $('#target').value = mode === 'compress' ? '150' : '400';
    updatePresets();
  }
  const select = $('#output'); select.value = mode === 'compress' ? 'original' : 'webp';
  select.querySelector('[value="original"]').hidden = mode === 'convert';
  select.disabled = mode === 'compress';
  $('#output-field').hidden = mode !== 'convert';
  $('#svg-url-form').hidden = $('#svg-settings').hidden = mode !== 'svg';
  $('.workspace').classList.toggle('svg-mode', mode === 'svg');
  $('.constraints-group').hidden = mode !== 'convert';
  $('.workspace').classList.toggle('convert-mode', mode === 'convert');
  $('#svg-summary').hidden = mode !== 'svg';
  $('.preserve').hidden = mode !== 'convert'; $('#preserve-note').hidden = mode === 'svg';
  $('.engine-note').hidden=mode==='compress'&&unrestricted(); $('.engine-note').textContent = mode === 'svg' ? 'SVG 轉 PNG 不需下載影片轉檔工具。' : '首次處理影片或動畫時，需下載轉檔工具（約 10 MB），之後會存在瀏覽器中重複使用。較大的檔案建議使用電腦版 Chrome 或 Edge。';
  $('#output-note').textContent = mode === 'compress' ? IMAGE_OUTPUT_NOTE : '動畫輸出不含音訊。';
  restoreMode();message(''); updateCompressionSettings(); render(); if(animate)fadeSettings();
}
function render() {
  if (!packing) $('#zip-status').textContent = '';
  const queue = $('#queue'); const scrollTop=queue.scrollTop; queue.replaceChildren();
  if (!files.length) {
    const empty = document.createElement('div'); empty.className = 'empty';
    empty.append(icon(mode === 'compress' ? 'files' : mode === 'convert' ? 'film' : 'image')); const p = document.createElement('p'); p.textContent = '尚未加入檔案';
    empty.append(p); queue.append(empty);
  }
  for (const item of files) {
    const row = document.createElement('article'); row.className = 'file-row' + (item.processing ? ' processing' : '') + (!item.status && !item.result ? ' queued' : '');
    const isVideo = isVideoFile(item.file.name), largeVideo = isVideo && item.file.size > LARGE_VIDEO, heic = isHeicFile(item.file.name);
    // Most browsers cannot draw HEIC, so show an icon until the JPG result exists.
    const placeholder = largeVideo || (heic && !item.resultUrl);
    // Reuse the decoded thumbnail; rebuilding it on every status change reloads each source file.
    const thumb = item.thumb || document.createElement(placeholder ? 'div' : isVideo ? 'video' : 'img'); thumb.className = 'thumbnail';
    if (item.thumb) { if (largeVideo) thumb.classList.add('large-media'); }
    else if (placeholder) { thumb.classList.add('large-media'); thumb.append(icon(largeVideo ? 'film' : 'image')); thumb.setAttribute('aria-label', largeVideo ? '大型影片' : 'HEIC 圖片'); }
    else { thumb.src = heic ? item.resultUrl : item.url; if (!isVideo) { thumb.alt = ''; thumb.loading = 'lazy'; thumb.decoding = 'async'; } else { thumb.muted = true; thumb.preload = 'metadata'; } }
    if (!heic) item.thumb = thumb;
    const body = document.createElement('div'); body.className = 'file-details';
    const name = document.createElement('p'); name.className = 'file-name'; name.textContent = item.file.name; name.title = item.file.name;
    const meta = document.createElement('p'); meta.className = 'file-meta'; meta.textContent = formatBytes(item.file.size);
    const status = document.createElement('p'); status.className = 'file-status ' + (item.error ? 'error' : item.result ? (item.result.met || item.result.converted) ? 'success' : 'warning' : ''); status.textContent = item.processing ? '處理中…' : item.status || '等待處理'; status.dataset.id = item.id;
    if(item.result){
      const r=item.result, reduction=Math.round((1-r.size/item.file.size)*1000)/10;
      const compactBytes=n=>{const [v,u]=formatBytes(n).split(' ');return Number.isFinite(+v)?Number(v).toString()+' '+u:formatBytes(n)};
      const pill=document.createElement('span');pill.className='result-pill '+(r.converted||r.unbounded||r.met?'success':'warning');pill.textContent=r.converted?'已轉檔':r.unbounded?(r.unchanged?'保留原檔':r.convertedTo&&reduction<=0?'已轉檔':'已壓縮'):r.met?'已達標':'未達標';
      const metrics=document.createElement('span');metrics.className='result-metrics';metrics.textContent=compactBytes(item.file.size)+' → '+compactBytes(r.size)+(reduction>0?' · −'+reduction+'%':reduction<0?' · +'+Math.abs(reduction)+'%':'')+(r.converted?' · '+r.width+' × '+r.height+' px · PNG':r.convertedTo?' · '+(r.convertedTo==='webp'?'WebP':r.convertedTo.toUpperCase()):'')+(r.resized?' · '+r.width+' × '+r.height+' px':'');
      status.className='file-status compact-result';status.replaceChildren(pill,...(mode==='convert'?[]:[metrics]));status.title=item.status||'';status.setAttribute('aria-label',item.status||status.textContent);
      body.append(name,status);
    }else {body.append(name);if(!item.processing)body.append(meta,status);}
    if(!item.processing && Number.isFinite(item.elapsedMs) && (mode==='convert'||isVideo)){const time=document.createElement(mode==='convert'&&item.result?'span':'p');time.className='media-result-time file-meta';time.textContent='處理時間 '+elapsedText(item.elapsedMs);if(mode==='convert'&&item.result){time.classList.add('inline-result-time');status.classList.add('convert-result');status.append(time);}else body.append(time);}
    if (item.processing) { const area=document.createElement('div');area.className='media-row-progress';const progress = document.createElement('progress');progress.className='shared-progress';progress.setAttribute('aria-label', '編碼處理中');const time=document.createElement('div');time.className='media-elapsed';time.dataset.elapsedId=item.id;time.textContent='已耗時 '+elapsedText(performance.now()-item.started);const line=document.createElement('div');line.className='media-progress-line';const info=document.createElement('div');info.className='media-progress-info';const size=document.createElement('span');size.className='media-source-size';size.textContent=formatBytes(item.file.size);info.append(status,size);line.append(info,time);area.append(progress,line);body.append(area); }
    const actions = document.createElement('div'); actions.className = 'row-actions';
    if (item.result) {
      const download = document.createElement('a'); download.className = 'download'; download.href = item.resultUrl;
      download.download = resultFilename(item); download.setAttribute('aria-label','下載 '+item.file.name);download.title='下載檔案';download.append(icon('download'));actions.append(download);
    }
    if(item.processing){const stop=document.createElement('button');stop.type='button';stop.className='text-button row-stop';stop.textContent=controller?.signal.aborted?'停止中…':'停止處理';stop.disabled=controller?.signal.aborted;stop.onclick=()=>$('#cancel').click();actions.append(stop)}
    const remove = document.createElement('button'); remove.className = 'icon-button'; remove.type = 'button'; remove.setAttribute('aria-label', '移除 ' + item.file.name); remove.disabled = busy&&!item.processing || removeAfterStop===item; remove.append(icon('x'));
    remove.onclick = () => { if(item.processing){removeAfterStop=item;$('#cancel').click();render();return}if(busy)return;release(item);files=files.filter(f=>f!==item);render(); };
    let thumbnail=thumb;
    if(item.result?.blob && item.resultUrl && !item.processing && !item.error){
      const type=item.result.blob.type;
      if(type.startsWith('image/')||type.startsWith('video/')){
        const preview=document.createElement('a');
        preview.className='result-preview';
        preview.href=item.resultUrl;
        preview.target='_blank';
        preview.rel='noopener noreferrer';
        preview.title='預覽檔案';
        preview.setAttribute('aria-label','預覽 '+resultFilename(item)+'（在新分頁開啟）');
        // Keep the original thumbnail static; the linked Blob is the actual output.
        const overlay=document.createElement('span');
        overlay.className='preview-overlay';
        overlay.setAttribute('aria-hidden','true');
        overlay.append(icon('zoom-in'));
        preview.append(thumb,overlay);
        thumbnail=preview;
      }
    }
    actions.append(remove); row.append(thumbnail, body, actions); queue.append(row);
  }
  sync(); refreshIcons(); queue.scrollTop=scrollTop;
}
function addFiles(incoming) {
  if (busy) return;
  const errors = [];
  for (let file of incoming) {
    const extension = file.name.split('.').pop().toLowerCase();
    if (!acceptedExtensions().includes(extension)) { errors.push(`${file.name}：${unrestricted() ? '不指定大小僅支援圖片，影片請使用「指定大小」。' : '此模式不支援這個格式，請切換上方模式或選擇支援的檔案。'}`); continue; }
    const error = inputError(file, mode); if (error) { errors.push(`${file.name}：${error}`); continue; }
    if (mode === 'svg') file = new File([file], file.name, { type: 'image/svg+xml' });
    files.push({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) });
  }
  fileFeedback(errors.join(' '), errors.length > 0); message(''); render(); $('#file-input').value = '';
}
$('#choose').onclick = () => $('#file-input').click();
$('#file-input').onchange = e => addFiles(e.target.files);
for (const b of document.querySelectorAll('[data-mode]')) b.onclick = () => setMode(b.dataset.mode);
const drop = $('#dropzone');
drop.addEventListener('click', event => {
  if (busy || event.defaultPrevented || event.target.closest('button,a,input,select,textarea,label,form,[contenteditable]')) return;
  $('#file-input').click();
});
for (const event of ['dragover', 'dragenter']) drop.addEventListener(event, e => { e.preventDefault(); if (!busy) drop.classList.add('dragging'); });
for (const event of ['dragleave', 'drop']) drop.addEventListener(event, e => { e.preventDefault(); drop.classList.remove('dragging'); });
drop.addEventListener('drop', e => addFiles(e.dataTransfer.files));
// A file dropped outside the frame would otherwise make the browser leave the page and lose the queue.
const hasFiles = transfer => [...(transfer?.types || [])].includes('Files');
document.addEventListener('dragover', e => { if (hasFiles(e.dataTransfer)) e.preventDefault(); });
document.addEventListener('drop', e => {
  if (!hasFiles(e.dataTransfer) || e.defaultPrevented) return;
  e.preventDefault(); if (mode !== 'psd') addFiles(e.dataTransfer.files);
});
document.addEventListener('paste', e => {
  const pasted = [...(e.clipboardData?.files || [])];
  if (!pasted.length || busy || mode === 'psd') return;
  e.preventDefault(); addFiles(pasted);
});
window.addEventListener('beforeunload', e => { if (busy || psdBusy()) { e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !batch) document.title = PAGE_TITLE; });
$('#clear').onclick = () => { files.forEach(release); files = []; fileFeedback(''); message(''); render(); };
for (const b of document.querySelectorAll('[data-size]')) b.onclick = () => { const kb=Number(b.dataset.size); $('#unit').value = kb>=1000?'1000000':'1000'; $('#target').value = String(kb>=1000?kb/1000:kb); updatePresets(); rememberSettings(); };
function updatePresets() { document.querySelectorAll('[data-size]').forEach(b => { const selected = Number(b.dataset.size) === Number($('#target').value) * Number($('#unit').value) / 1000; b.classList.toggle('selected', selected); b.setAttribute('aria-pressed', String(selected)); }); sync(); }
$('#target').oninput = $('#unit').onchange = updatePresets;
for (const node of document.querySelectorAll('[name="compression-method"]')) node.onchange = () => { fileFeedback(''); updateCompressionSettings(); };
// Radios fire "input" before their "change" handler updates #output, so syncing then would undo the choice.
const settingsChanged = () => { sync(); rememberSettings(); };
$('#settings-form').addEventListener('change', settingsChanged);
for (const id of ['target', 'svg-width']) $('#' + id).addEventListener('input', settingsChanged);
$('#cancel').onclick = () => { controller?.abort(); if (!packing) { stopEngine(); message('正在停止處理。已完成的檔案仍可下載。');if(active.size)render(); } };
$('#settings-form').onsubmit = async e => {
  e.preventDefault(); if (busy || !files.length || (unrestricted() && files.some(item => isVideoFile(item.file.name)))) return;
  let target = null; try { if (mode !== 'svg' && !unrestricted()) target = targetBytes($('#target').value, $('#unit').value); } catch (e) { message(e.message); return; }
  const output = mode === 'compress' ? 'original' : $('#output').value;
  const pending = pendingFiles(), queue = pending.length ? pending : [...files], key = settingsKey();
  batch = { done: 0, total: queue.length };
  const showProgress = () => { document.title = `處理中 ${batchIndex()}/${batch.total} — 小一點`; };
  busy = true; removeAfterStop=null; controller = new AbortController(); const signal = controller.signal;
  const timer=setInterval(()=>{for(const item of active)for(const n of document.querySelectorAll('[data-elapsed-id]'))if(n.dataset.elapsedId===item.id)n.textContent='已耗時 '+elapsedText(performance.now()-item.started)},1000);
  let completed = 0;
  message('正在處理檔案，請保持此頁面開啟。'); render();
  const processItem = async item => {
      showProgress();
      if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
      active.add(item);item.started=performance.now();item.elapsedMs=null;item.result = null; item.resultUrl = null; item.error = false; item.processing = true; item.status = '正在準備…'; render();
      try {
        const report = text => { item.status = text; }; // Keep encoder diagnostics internal; show only the stable processing state.
        const result = mode === 'svg' ? await convertSvg(item.file, { width: $('#svg-width').value, scale: $('#svg-scale').value, background: $('#svg-background').value }, signal, report) : await processMedia(item.file, mode === 'compress' ? imageOutput(item.file.name, $('#image-output').value) : output, target, signal, report, { level: $('#compression-level').value, maxSide: mode === 'compress' ? Number($('#image-size').value) : 0, imagePool });
        if (signal.aborted) throw new DOMException('已停止', 'AbortError');
        item.result = result; item.settingsKey = key; item.resultUrl = URL.createObjectURL(result.blob);
        const reduction = Math.round((1 - result.size / item.file.size) * 100);
        item.status = mode==='convert' ? `${result.met?'已達標':'未達標'}${!result.met?'。仍超過目標大小，可下載本次最小的處理結果。':''}` : result.converted ? `已轉檔 · ${result.width} × ${result.height} px · ${formatBytes(result.size)} · PNG` : result.unbounded ? `${result.unchanged ? '保留原檔，未找到更小的結果' : '已壓縮'} · ${formatBytes(result.size)}${reduction > 0 ? ` · 減少 ${reduction}%` : ''}${result.lossless ? ' · 無損編碼' : ''}` : `${result.met ? '已達標' : '未達標'} · ${formatBytes(result.size)} / 目標 ${formatBytes(target)}${reduction > 0 ? ` · 減少 ${reduction}%` : ''}${result.unchanged ? ' · 保留原檔' : ''}${result.lossless ? ' · 無損編碼' : ''}${!result.met ? '。仍超過目標大小，可下載本次最小的處理結果。' : ''}`;
        completed++;
      } catch (error) {
        item.error = !signal.aborted;
        item.status = signal.aborted ? '已停止處理，可重新開始。' : error.message || '無法完成處理。請重新選擇檔案，或改用較小的檔案再試。';
      } finally { item.elapsedMs=performance.now()-item.started;item.processing = false;active.delete(item);batch.done++;if(removeAfterStop===item){release(item);files=files.filter(f=>f!==item);removeAfterStop=null}showProgress();render(); }
  };
  let imagePool = null;
  try {
    const parallel = [], sequential = [];
    for (const item of queue) (mode === 'compress' && await canRunInParallel(item.file, imageOutput(item.file.name, $('#image-output').value)).catch(() => false) ? parallel : sequential).push(item);
    if (parallel.length && !signal.aborted) {
      const size = Math.min(parallel.length, imagePoolSize(navigator.hardwareConcurrency, navigator.deviceMemory));
      const pool = imagePool = createImagePool(size);
      signal.addEventListener('abort', () => pool.close(new DOMException('處理已停止', 'AbortError')), { once: true });
      await Promise.all(Array.from({ length: size }, async () => { while (parallel.length && !signal.aborted) await processItem(parallel.shift()); }));
      pool.close(); imagePool = null;
    }
    for (const item of sequential) { if (signal.aborted) break; await processItem(item); }
    if(signal.aborted)message('已停止處理。已完成的檔案仍可下載。');
    if (!signal.aborted) message('');
  } finally { clearInterval(timer);imagePool?.close();active.clear();removeAfterStop=null;busy = false; batch = null;
    document.title = document.hidden && !signal.aborted ? '處理完成 — 小一點' : PAGE_TITLE; render(); }
  if (!signal.aborted && $('#auto-download').checked) downloadFinished(queue);
};
// Keyboard navigation between tool tabs follows the WAI tabs pattern.
$('.tool-tabs').addEventListener('keydown', e => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || busy || psdBusy()) return;
  e.preventDefault(); const modes = ['compress', 'convert', 'svg', 'psd'];
  const next = e.key === 'Home' ? modes[0] : e.key === 'End' ? modes.at(-1) : modes[(modes.indexOf(mode) + (e.key === 'ArrowRight' ? 1 : modes.length - 1)) % modes.length];
  setMode(next); document.getElementById(next + '-tab').focus();
});
$('#svg-url-form').onsubmit = async e => {
  e.preventDefault(); if (busy || mode !== 'svg') return;
  busy = true; controller = new AbortController(); sync(); message('正在讀取 SVG，請稍候…');
  try {
    const file = await loadSvgUrl($('#svg-url').value, controller.signal);
    busy = false; const previousCount = files.length; addFiles([file]); if (files.length > previousCount) message('SVG 已加入清單。設定輸出尺寸後，按「轉成 PNG」。');
  } catch (error) { message(controller.signal.aborted ? '已停止讀取網址。' : error.message); }
  finally { busy = false; sync(); }
};
document.querySelectorAll('[name="video-output"]').forEach(node => node.addEventListener('change', () => { if (node.checked) { $('#output').value = node.value; $('#output').dispatchEvent(new Event('change', { bubbles: true })); } }));
$('#output-field').hidden = true;
restoreMode();
updateCompressionSettings();
render();

if (location.hash === '#svg') setMode('svg',false);
if (location.hash === '#psd') setMode('psd',false);


$('#auto-download').checked = loadAutoDownload();
$('#auto-download').onchange = e => storeAutoDownload(e.target.checked);
// One download per run: browsers block or prompt for several automatic downloads.
function downloadFinished(items) {
  const ready = items.filter(item => files.includes(item) && item.result?.blob && !item.error);
  if (ready.length > 1) return downloadZip(ready);
  if (!ready.length) return;
  const link = document.createElement('a');
  link.href = ready[0].resultUrl; link.download = resultFilename(ready[0]);
  document.body.append(link); link.click(); link.remove();
}
$('#download-zip').onclick = () => downloadZip(files);
async function downloadZip(items) {
  if (busy) return;
  busy = packing = true; controller = new AbortController();
  $('#zip-status').textContent = '正在準備 ZIP…'; sync();
  $('#cancel').textContent = '取消打包';
  try {
    const { blob, count } = await createResultZip(items, controller.signal, (done, total) => { $('#zip-status').textContent = `正在打包 ${done} / ${total} 個檔案…`; });
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = 'media-press-results.zip'; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    $('#zip-status').textContent = `已打包 ${count} 個檔案，ZIP 下載已開始。`;
  } catch (error) {
    $('#zip-status').textContent = controller.signal.aborted ? '已取消打包，處理結果仍可下載。' : '無法完成 ZIP 打包，請重試或使用個別下載。';
  } finally {
    busy = packing = false; $('#cancel').textContent = '停止處理'; sync();
  }
}

// Selects can match :focus-visible even after a mouse click. Track Tab navigation
// so pointer users do not get duplicate rings on a field and its unit selector.
document.addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey) {
    document.documentElement.classList.remove('keyboard-navigation');
  } else if (['Tab','ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
    document.documentElement.classList.add('keyboard-navigation');
  }
}, true);
document.addEventListener('pointerdown', () => document.documentElement.classList.remove('keyboard-navigation'), true);


function updateQueueFade(q){const overflow=q.scrollHeight-q.clientHeight>2;q.classList.toggle('fade-top',overflow&&q.scrollTop>2);q.classList.toggle('fade-bottom',overflow&&q.scrollTop+q.clientHeight<q.scrollHeight-2)}
for(const q of document.querySelectorAll('.workspace .queue')){const update=()=>updateQueueFade(q);q.addEventListener('scroll',update,{passive:true});if('ResizeObserver' in window)new ResizeObserver(update).observe(q);new MutationObserver(update).observe(q,{childList:true,subtree:true});update()}


// Processing details are optional overlays; close without changing CTA or page height.
const processingDetails = [...document.querySelectorAll('.settings-details')];
document.addEventListener('pointerdown', event => {
  if (event.target.closest('.settings-details')) return;
  processingDetails.forEach(node => { node.open = false; });
}, true);
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const open = processingDetails.find(node => node.open);
  if (!open) return;
  open.open = false;
  open.querySelector('summary')?.focus();
}, true);
