// Keep the FFmpeg download (about 10 MB) in Cache Storage. Hosts such as GitHub Pages only
// allow a few minutes of HTTP caching, which would otherwise repeat the download on later visits.
const CACHE = 'media-press-engine';
async function openStore() { try { return await globalThis.caches?.open(CACHE); } catch { return undefined; } }

/** Run `use(bytes)` with the engine file. A stored copy that cannot be used is dropped and downloaded once more. */
export async function withEngineFile(url, signal, use) {
  const store = await openStore();
  let stored;
  try { stored = await (await store?.match(url))?.arrayBuffer(); } catch {}
  if (stored) {
    try { return await use(stored); }
    catch (error) {
      if (signal.aborted) throw error;
      try { await store.delete(url); } catch {}
    }
  }
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('無法載入轉檔工具。請確認網路連線後再試。');
  const bytes = await response.arrayBuffer(); // Rejects on a truncated download.
  const result = await use(bytes);
  // Store only a copy that worked. Full or blocked storage must not stop the conversion.
  try {
    if (store) {
      await store.put(url, new Response(bytes));
      for (const request of await store.keys()) if (request.url !== new URL(url, globalThis.location?.href).href) await store.delete(request);
    }
  } catch {}
  return result;
}
