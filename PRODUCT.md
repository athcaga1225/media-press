# Product
<!-- impeccable:product-schema 1 -->
## Platform
web
## Product Purpose
繁體中文線上媒體壓縮與轉檔，參考 ezgif.com。使用者指定目標大小，系統實際量測輸出並報告是否達標。
## Capabilities and Constraints
壓縮 JPG、PNG、WebP、GIF、MP4；MP4、MOV 轉 WebP、GIF。
使用者確認：保留原始尺寸、影格率；做不到指定大小就提示。保留完整片長。
KB = 1000 bytes。不得偽造成功、進度或結果。
## Stack
Implementation assumption: Vite vanilla JavaScript, browser-local Canvas and FFmpeg WASM. No uploaded user media, no account required by the application itself. Hosting may require owner sign-in.
## Open decisions
Large-file server processing, public audience and custom domain are not requested. Working name「小一點」is an implementation choice.

新增 SVG 檔案與公開 HTTPS 網址轉 PNG，支援自訂等比例寬度、1×/2×/4× 與透明／白色背景；網址受來源 CORS 限制。SVG 分頁不套用檔案大小壓縮上限。

MP4／MOV 輸入上限 500 MB；圖片維持 100 MB、SVG 5 MB。大影片使用 WORKERFS 按需讀取，但解碼與輸出仍受瀏覽器記憶體限制。
