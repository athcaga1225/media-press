export function resultFilename(item) {
  const extension = item.file.name.split('.').pop().toLowerCase();
  if ((extension === 'jpeg' ? 'jpg' : extension) === item.result.format) return item.file.name;
  return item.file.name.replace(/\.[^.]+$/, '') + '.' + item.result.format;
}

export function uniqueArchiveNames(names) {
  const used = new Set();
  return names.map(raw => {
    let name = raw.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/g, '') || 'file';
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = '_' + name;
    let candidate = name, suffix = 2;
    while (used.has(candidate.normalize('NFC').toLowerCase())) candidate = `重複檔案 ${suffix++}/${name}`;
    used.add(candidate.normalize('NFC').toLowerCase());
    return candidate;
  });
}

export async function createResultZip(items, signal, report = () => {}) {
  signal.throwIfAborted();
  const results = items.filter(item => item.result?.blob && !item.error);
  if (!results.length) throw new Error('尚無可打包的處理結果。');
  const { ZipWriter, BlobWriter, BlobReader } = await import('@zip.js/zip.js');
  signal.throwIfAborted();
  const names = uniqueArchiveNames(results.map(resultFilename));
  // Media is already compressed. Store unchanged bytes and stream one Blob at a
  // time, rather than recompressing or copying every file into an ArrayBuffer.
  const writer = new ZipWriter(new BlobWriter('application/zip'), { level: 0, bufferedWrite: false, useWebWorkers: false });
  try {
    report(0, results.length);
    for (let i = 0; i < results.length; i++) {
      signal.throwIfAborted();
      await writer.add(names[i], new BlobReader(results[i].result.blob), { signal });
      report(i + 1, results.length);
    }
    signal.throwIfAborted();
    const blob = await writer.close();
    signal.throwIfAborted();
    return { blob, count: results.length };
  } catch (error) {
    try { await writer.close(); } catch {}
    throw error;
  }
}
