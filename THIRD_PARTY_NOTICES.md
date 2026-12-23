# Third-party notices

FFmpeg WASM 0.12.10 core is distributed with this application in public/engine. It contains FFmpeg and GPL components including x264. The wrapper @ffmpeg/ffmpeg is MIT licensed; the core is subject to its component licenses, including GPL. Preserve this notice when redistributing.

- FFmpeg WASM core source and build recipes: https://github.com/ffmpegwasm/ffmpeg.wasm/tree/v0.12.10
- Core build sources: https://github.com/ffmpegwasm/ffmpeg.wasm/tree/v0.12.10/packages/core
- FFmpeg source: https://github.com/FFmpeg/FFmpeg
- x264 source: https://code.videolan.org/videolan/x264
- GPL v2: https://www.gnu.org/licenses/old-licenses/gpl-2.0.html
- GPL v3: https://www.gnu.org/licenses/gpl-3.0.html
- Lucide icons: https://github.com/lucide-icons/lucide/blob/main/LICENSE (ISC)
- Vite: https://github.com/vitejs/vite/blob/main/LICENSE (MIT)

Exact package versions are recorded in package-lock.json. The generated FFmpeg core JavaScript is copied unmodified; WASM is gzip-compressed for transfer and decompressed unmodified in the browser. The application source does not modify the FFmpeg core.

GIF optimization uses gifsicle-wasm-browser 1.5.19 (MIT wrapper), embedding Gifsicle 1.92 (GPL-2.0).
- Wrapper and build source: https://github.com/renzhezhilu/gifsicle-wasm-browser
- Gifsicle corresponding source: https://github.com/kohler/gifsicle/tree/v1.92
- License: https://github.com/kohler/gifsicle/blob/v1.92/COPYING

ZIP downloads use @zip.js/zip.js 2.25.1 (BSD-3-Clause). Source: https://github.com/gildas-lormeau/zip.js . Full notice is included in public/engine/NOTICE.txt.

HEIC decoding uses libheif-js 1.23.7 (LGPL-3.0), an unmodified WebAssembly build of libheif with libde265 (LGPL-3.0). It is loaded as a separate worker file only when needed.
- Build source: https://github.com/catdad-experiments/libheif-js
- libheif source: https://github.com/strukturag/libheif
- libde265 source: https://github.com/strukturag/libde265
- License: https://www.gnu.org/licenses/lgpl-3.0.html
