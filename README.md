# 小一點 · Media Press

繁體中文的瀏覽器圖片與影片壓縮工具。

## 開發

需要 Node.js 22 及 npm。

```sh
npm ci
npm run dev
```

啟動與建置前會自動準備引擎和字型。第一次需要網路下載固定版本的繁體中文字型，並驗證 SHA-256；後續使用本機快取。

正式輸出：`npm run build`，將 `dist/` 部署至靜態網站主機。引擎隨站提供，不依賴外部 CDN。`public/engine/ffmpeg-core.wasm.bin` 是 gzip 壓縮的 WASM；刻意使用 `.bin` 副檔名，避免主機自動宣告 Content-Encoding 導致重複解壓縮。瀏覽器載入時解壓縮，首次下載約 10.3 MB。

## 功能與界線

- 同格式壓縮 JPG / PNG / WebP / GIF / MP4。
- MP4、MOV 轉 WebP / GIF（動畫不含音訊）。
- KB 使用十進位：400 KB = 400,000 bytes。逐次編碼，依實際輸出位元組數判定成功；不填充、不截斷檔案來偽造大小。
- 依使用者要求保留像素尺寸、來源影格時間與完整片長。無法符合上限時仍可下載本次最小結果，但明確標示未達標。
- JPG / 靜態 WebP 使用 Canvas 品質搜尋；PNG 使用 FFmpeg 色盤量化；GIF 使用原始影片建立不同抖色的 256 色版本，再由 Gifsicle 進行差異區域最佳化、色彩與有損程度搜尋（可能減少色彩與透明度細節）；動態 WebP 使用 libwebp_anim 整體動畫編碼、最高壓縮方法 6，先測真正無損，再依目標容量搜尋有損品質 0–100；MP4 以 H.264 / AAC 位元率搜尋。
- 不會自動放大或縮小、不裁切片長。WebP 可合併相同畫面及儲存差異區域，保留播放時序，不主動降低 FPS。PNG 是色盤量化壓縮，不保證無損；GIF/WebP 重新輸出採無限循環。GIF 時間精度為 10 ms，WebP 為 1 ms，依格式精度四捨五入。
- MP4 保留首個視訊及首個音訊軌；字幕、多音軌、封裝中繼資料不保留。
- 瀏覽器記憶體內處理，單檔上限 100 MB、批次最多 10 檔；實際記憶體需求可高於檔案大小。
- 動態 WebP 解碼需支援 ImageDecoder（建議新版 Chrome / Edge），不支援時提示錯誤，避免動畫變成單張圖片。
- 超過 4,000 萬像素的靜態圖片拒絕處理。格式副檔名只作路由，真正可解碼性由 Canvas / FFmpeg 決定。
- 品質搜尋是有限次的啟發式搜尋，輸出大小不保證對參數嚴格單調；未達標不代表數學上不存在其他編碼。
- 下載的 JPG 與靜態 WebP 不保留 EXIF / GPS。

## 驗證

`npm test` 驗證大小邊界與品質搜尋。`node scripts/browser-qa.mjs` 使用本機 macOS Chrome 執行實際編碼與桌面、手機截圖，結果寫入 `.playwright/`（未納入版本控制）。此腳本會合成測試素材，不讀取使用者媒體。

## 部署

可將 `dist/` 部署到靜態網站主機。本機 `.openai/hosting.json` 保存個人 Sites 設定，不納入 GitHub；上傳原始碼本身不會發布網站。

## 第三方授權

使用 FFmpeg WASM、libx264、libwebp、Vite 和 Lucide。隨站提供的 FFmpeg 核心包含 GPL 元件。見 THIRD_PARTY_NOTICES.md 與隨引擎提供的授權／對應來源連結。

WebP 畫質回歸：`node scripts/webp-quality-qa.mjs`，對相同合成 MOV 比較舊版完整影格編碼與新版動畫編碼的大小、像素誤差及播放時間。這不是與 ezgif 或使用者原片的比較。


## GIF 最佳化

上傳 GIF 先嘗試保留畫面的結構最佳化，不先重新量化。影片轉 GIF 會直接從原始影片產生誤差擴散、固定抖色與無抖色三種色盤版本；各自比較結構最佳化、有損程度及色彩數搜尋。所有候選都從固定來源重新產生，避免累積有損轉碼。

以解碼後起始、中段及尾段的縮圖像素誤差選擇符合大小的候選，並驗證畫布尺寸與總播放時間。這是有限候選及有限樣本的比較，不保證每個片段的感知畫質最優。缺少 ImageDecoder 時使用參數估計排序。沒有縮放、裁切或主動減 FPS。

Gifsicle 的 Worker 支援真正取消。10 MB 以上的中間 GIF 採較快的 O1，較小檔案採 O3。新版 GIF 執行時套件延遲載入，媒體不會上傳。

回歸測試：`node scripts/gif-quality-qa.mjs` 驗證同容量的新舊畫質、原 GIF 與透明動畫的像素一致性、不可能的大小上限，以及正在執行的 Worker 取消。

## GitHub 版本管理

此專案使用獨立的 Git 儲存庫，預定為私人 `media-press`。只追蹤原始碼、套件鎖定檔、測試與說明；測試截圖、node_modules、建置輸出、本機 Sites 識別與下載快取不追蹤。

GitHub Actions 會在 main 分支推送和 pull request 時執行單元測試及正式建置，不部署網站。合成媒體的瀏覽器測試需另在有 Chrome 的本機執行。

## SVG → PNG

上傳 SVG 或貼上公開 HTTPS SVG 直接網址，支援 GitHub blob 連結。可指定寬度、1×/2×/4× 倍率與透明／白色背景。此模式以指定尺寸輸出 PNG，不套用壓縮大小上限。

網址於瀏覽器讀取，不附帳密與 referrer，20 秒逾時、最大 5 MB。來源必須允許 CORS，禁止跨站時提示改用上傳。最長輸出邊 16,384 px、總像素 4,000 萬以內。

SVG 經 XML 解析並以受限的 image context 繪製，不插入頁面 DOM。移除腳本和事件屬性，拒絕外部素材、CSS import 與 foreignObject，避免缺少內容的 PNG。文字建議轉為路徑以確保外觀一致。

`node scripts/svg-qa.mjs` 驗證上傳／網址、尺寸／倍率、透明度、GitHub 連結、viewBox／單位、錯誤輸入與桌面／手機排版。
