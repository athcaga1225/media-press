const SVG_NS = 'http://www.w3.org/2000/svg';
export const SVG_LIMIT = 5_000_000;
function check(signal) { if (signal?.aborted) throw new DOMException('處理已停止', 'AbortError'); }
export function svgUrl(value) {
  let url;
  try { url = new URL(value.trim()); } catch { throw new Error('請貼上完整的 SVG 網址，開頭須為 https://。'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('請使用公開的 HTTPS SVG 連結，網址中不可包含帳號或密碼。');
  if (url.hostname === 'github.com' && /^\/[^/]+\/[^/]+\/blob\//.test(url.pathname)) {
    url.hostname = 'raw.githubusercontent.com'; url.pathname = url.pathname.replace('/blob/', '/'); url.search = '';
  }
  url.hash = ''; return url.href;
}
export function svgDimensions(root) {
  const unit = { '': 1, px: 1, pt: 96 / 72, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, q: 96 / 101.6 };
  const length = text => {
    const match = (text || '').trim().match(/^(\d*\.?\d+(?:e[+-]?\d+)?)\s*(px|pt|pc|in|cm|mm|q)?$/i);
    return match ? Number(match[1]) * unit[(match[2] || '').toLowerCase()] : 0;
  };
  const box = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  const validBox = box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0;
  let width = length(root.getAttribute('width')), height = length(root.getAttribute('height'));
  if (!width && !height && validBox) { width = box[2]; height = box[3]; }
  else if (!width && height && validBox) width = height * box[2] / box[3];
  else if (!height && width && validBox) height = width * box[3] / box[2];
  width ||= 300; height ||= 150;
  if (![width, height].every(n => Number.isFinite(n) && n > 0)) throw new Error('SVG 的尺寸或 viewBox 不正確。');
  return { width, height, validBox };
}
export function parseSvg(text) {
  if (/<!ENTITY\b/i.test(text)) throw new Error('不支援含 XML 實體宣告的 SVG，請先匯出為一般 SVG。');
  // Standard SVG 1.1 files may include a public DOCTYPE. It is unnecessary for
  // image rendering; never resolve its external DTD.
  text = text.replace(/<!DOCTYPE[^>]*>/gi, '');
  let doc = new DOMParser().parseFromString(text, 'image/svg+xml'), root = doc.documentElement;
  if (doc.querySelector('parsererror') || root.localName !== 'svg' || (root.namespaceURI && root.namespaceURI !== SVG_NS)) throw new Error('無法讀取 SVG 內容。請選擇有效的 SVG 檔案，或使用 SVG 檔案的直接連結。');
  if (!root.namespaceURI) { root.setAttribute('xmlns', SVG_NS); doc = new DOMParser().parseFromString(new XMLSerializer().serializeToString(root), 'image/svg+xml'); root = doc.documentElement; }
  for (const node of [...doc.getElementsByTagName('*')]) {
    if (node.localName === 'foreignObject') throw new Error('此 SVG 含有尚不支援的內嵌 HTML。請先將內容轉為 SVG 路徑再試。');
    if (node.localName === 'script') { node.remove(); continue; }
    for (const attr of [...node.attributes]) {
      if (/^on/i.test(attr.name)) { node.removeAttributeNode(attr); continue; }
      if (attr.localName === 'href' && node.localName === 'a') { node.removeAttributeNode(attr); continue; }
      if (attr.localName === 'href' && attr.value && !attr.value.startsWith('#') && !/^data:image\/(png|jpeg|webp|gif);base64,/i.test(attr.value)) throw new Error('SVG 引用了外部素材，請先將圖片或參照嵌入 SVG 再轉檔。');
      for (const match of attr.value.matchAll(/url\(\s*['"]?([^)'"\s]+)['"]?\s*\)/gi)) {
        if (!match[1].startsWith('#') && !/^data:image\/(png|jpeg|webp|gif);base64,/i.test(match[1])) throw new Error('SVG 引用了外部素材，請先嵌入素材再轉檔。');
      }
    }
    if (node.localName === 'style') {
      if (/@import/i.test(node.textContent)) throw new Error('SVG 使用外部樣式，請先嵌入素材或將文字轉為路徑。');
      for (const match of node.textContent.matchAll(/url\(\s*['"]?([^)'"\s]+)['"]?\s*\)/gi)) {
        if (!match[1].startsWith('#') && !/^data:image\/(png|jpeg|webp|gif);base64,/i.test(match[1])) throw new Error('SVG 使用外部樣式或字型，請先嵌入素材或將文字轉為路徑。');
      }
    }
  }
  root.setAttribute('xmlns', SVG_NS);
  return { root, ...svgDimensions(root) };
}
export async function loadSvgUrl(value, signal) {
  check(signal);
  const url = svgUrl(value), timeout = new AbortController();
  const abort = () => timeout.abort(); signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => timeout.abort(), 20000);
  try {
    const response = await fetch(url, { signal: timeout.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!response.ok) throw new Error(`無法讀取此連結（HTTP ${response.status}）。請確認連結可公開開啟，或先下載 SVG 再選擇檔案。`);
    if (Number(response.headers.get('content-length')) > SVG_LIMIT) throw new Error('SVG 超過 5 MB，請改用較小的檔案。');
    const reader = response.body.getReader(), chunks = []; let size = 0;
    try {
      while (true) { check(signal); const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > SVG_LIMIT) throw new Error('SVG 超過 5 MB，請改用較小的檔案。'); chunks.push(value); }
    } finally { await reader.cancel().catch(() => {}); }
    const blob = new Blob(chunks, { type: 'image/svg+xml' });
    parseSvg(await blob.text()); check(signal);
    let name; try { name = decodeURIComponent(new URL(url).pathname.split('/').pop()); } catch {}
    name = (name || 'svg-from-url.svg').replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').slice(0, 180);
    if (!/\.svg$/i.test(name)) name += '.svg';
    return new File([blob], name, { type: 'image/svg+xml' });
  } catch (error) {
    check(signal);
    if (timeout.signal.aborted) throw new Error('讀取 SVG 超過等待時間。請重試，或先下載 SVG 再選擇檔案。');
    if (error instanceof TypeError) throw new Error('無法讀取此 SVG 網址。來源可能不允許跨站讀取，或目前無法連線。請先下載 SVG，再選擇檔案轉檔。');
    throw error;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
export async function convertSvg(file, options, signal, report) {
  check(signal);
  if (file.size > SVG_LIMIT) throw new Error('SVG 單檔上限為 5 MB。');
  const { root, width: nativeWidth, height: nativeHeight, validBox } = parseSvg(await file.text());
  const requested = options.width === '' ? nativeWidth : Number(options.width);
  const scale = Number(options.scale);
  if (!Number.isFinite(requested) || requested <= 0 || ![1, 2, 4].includes(scale)) throw new Error('請輸入有效的 PNG 寬度與倍率。');
  const width = Math.max(1, Math.round(requested * scale)), height = Math.max(1, Math.round(requested * nativeHeight / nativeWidth * scale));
  if (width > 16384 || height > 16384 || width * height > 40_000_000) throw new Error('輸出尺寸過大，請降低寬度或倍率（最長邊 16,384 px、總像素 4,000 萬以內）。');
  if (!validBox) root.setAttribute('viewBox', `0 0 ${nativeWidth} ${nativeHeight}`);
  root.setAttribute('width', String(width)); root.setAttribute('height', String(height));
  root.style.setProperty('width', `${width}px`, 'important'); root.style.setProperty('height', `${height}px`, 'important');
  // The parsed SVG is never inserted into the page DOM. SVG loaded as an image
  // has the browser's restricted image context, not an executable document.
  const source = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }));
  const image = new Image();
  try {
    report(`正在產生 PNG：${width} × ${height} px…`);
    await new Promise((resolve, reject) => {
      const abort = () => finish(new DOMException('處理已停止', 'AbortError'));
      const timer = setTimeout(() => finish(new Error('SVG 繪製逾時，請減少尺寸或簡化 SVG。')), 15000);
      const finish = error => { clearTimeout(timer); signal?.removeEventListener('abort', abort); image.onload = image.onerror = null; error ? reject(error) : resolve(); };
      image.onload = () => finish(); image.onerror = () => finish(new Error('無法繪製此 SVG，請確認素材已嵌入、SVG 可正常開啟。'));
      signal?.addEventListener('abort', abort, { once: true }); image.src = source; if (signal?.aborted) abort();
    });
    check(signal);
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    try {
      const ctx = canvas.getContext('2d');
      if (options.background === 'white') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height); }
      ctx.drawImage(image, 0, 0, width, height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      check(signal); if (!blob) throw new Error('無法產生 PNG。請降低輸出寬度或倍率後再試。');
      return { blob, size: blob.size, format: 'png', width, height, converted: true };
    } finally { canvas.width = canvas.height = 1; }
  } finally { image.src = ''; URL.revokeObjectURL(source); }
}
