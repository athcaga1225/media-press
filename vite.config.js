import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
const engine = JSON.parse(readFileSync(new URL('./node_modules/@ffmpeg/core/package.json', import.meta.url), 'utf8'));
export default defineConfig({
  define: { __ENGINE_VERSION__: JSON.stringify(engine.version) },
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'] }
});
