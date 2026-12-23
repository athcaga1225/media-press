// Remember output settings only; file names and media are never stored.
const KEY = 'media-press-settings-v1';
const choices = {
  unit: ['1000', '1000000'], 'compression-level': ['high', 'balanced', 'small'],
  'svg-scale': ['1', '2', '4'], 'svg-background': ['transparent', 'white'],
  'image-output': ['original', 'jpg', 'png', 'webp'],
  'image-size': ['0', '2560', '1920', '1280', '800']
};
const outputs = { compress: ['original'], convert: ['webp', 'gif'], svg: ['original', 'webp'] };
export function cleanSettings(raw) {
  const clean = new Map();
  for (const mode of Object.keys(outputs)) {
    const saved = raw?.[mode];
    if (!saved || typeof saved.values !== 'object' || !saved.values) continue;
    const values = {};
    for (const [id, allowed] of Object.entries({ ...choices, output: outputs[mode] })) if (allowed.includes(saved.values[id])) values[id] = saved.values[id];
    // A target only makes sense together with its unit.
    const bytes = Number(saved.values.target) * Number(values.unit);
    if (bytes >= 1000 && bytes <= 100000000) values.target = String(saved.values.target); else delete values.unit;
    clean.set(mode, { values, method: saved.method === 'auto' ? 'auto' : 'target' });
  }
  return clean;
}
export function loadSettings() {
  try { return cleanSettings(JSON.parse(localStorage.getItem(KEY))); } catch { return new Map(); }
}
export function storeSettings(settings) {
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(settings))); } catch {}
}
const AUTO_KEY = 'media-press-auto-download';
export function loadAutoDownload() { try { return localStorage.getItem(AUTO_KEY) === '1'; } catch { return false; } }
export function storeAutoDownload(on) { try { localStorage.setItem(AUTO_KEY, on ? '1' : '0'); } catch {} }
