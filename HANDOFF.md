# Media Press／小一點交接

更新日期：2026-12-23（Asia/Taipei）。描述 main 分支目前的狀態。PSD／PSB 引擎的詳細開發紀錄見 `PSD-HANDOFF.md`。

## 接手入口

- GitHub Pages 網站：https://athcaga1225.github.io/media-press/
- GitHub：https://github.com/athcaga1225/media-press ，分支 main。
- 推送到 main 會自動測試、建置並發布到 GitHub Pages。改到 `src/engine.js` 或 `src/search.js` 時會多跑 WebP 品質比較，約 5–9 分鐘。
- 另有 https://media-press-ad2.athcaga357.chatgpt.site/ ，歷史與發布流程獨立，2026-12-23 的更新沒有同步過去。兩邊的 Git 歷史不可互相覆蓋。
- 本專案與 LocalDriveManager 無關，勿修改或推送到該儲存庫。

開工前先讀本文件、`README.md`、`DESIGN.md`，確認遠端 main 是否有新變更。不覆蓋他人修改，不 force push。使用者閱讀繁體中文，回報請用繁體中文。

## 使用者已確認的產品規則

1. 指定大小時保留原始像素尺寸、影格率與完整片長；無法達標就明確標示「未達標」，仍可下載本次最小結果。不得自動縮放、降 FPS、裁切或偽造大小與進度。
2. KB／MB 為十進位。快捷值 150 KB、400 KB、1 MB。壓縮分頁首次使用預設 150 KB，影片轉檔預設 400 KB，之後記住使用者設定。
3. 圖片有「指定大小」與「不指定大小」，切換時版面與按鈕不移動。
4. 批次不限檔案數，逐檔處理。保留原檔名，轉檔只替換副檔名；ZIP 內重名放到不同資料夾。
5. 自動下載：單一檔案直接下載、不打包；多個檔案打包成一個 ZIP。預設關閉。
6. 所有處理都在瀏覽器完成，不上傳使用者檔案。讀取外部 SVG 網址會向該來源發出請求。
7. 上限：影片 500 MB、圖片 100 MB、SVG 5 MB、靜態圖片 4,000 萬像素。這不保證每個檔案都能成功。
8. 不需要為 iPhone 另外最佳化（2026-12-23 使用者決定）。既有 HEIC 支援與手機版面保留。

9. 壓縮分頁不提供圖片輸出格式與最長邊選單：曾於 2026-12-23～24 上線，使用者試用後表示不需要。引擎仍支援（`imageOutput`、`maxSide`），未經要求不要再加回介面。

## 目前四個分頁

| 分頁 | 狀態 |
| --- | --- |
| 壓縮檔案 | JPG／PNG／WebP／HEIC／GIF／MP4；HEIC 轉 JPG，其他保留原格式與尺寸 |
| 影片轉 WebP / GIF | MP4／MOV 輸入，動畫不含音訊 |
| SVG 轉 PNG | 上傳或公開 HTTPS 網址；寬度、倍率、透明／白底 |
| PSD / PSB 處理 | 已開放。RGB 8-bit 三通道；依百分比、公分或像素等比例縮小並設定 DPI，保留圖層與智慧型物件原始素材；多檔依序處理 |

### PSD／PSB 限制

- PSB 需要瀏覽器的 OPFS 暫存空間；PSD 限 128 MiB、約 10.6 MP。
- 部分向量與圖層效果是近似換算，介面會提醒使用者保留原檔並用 Photoshop 確認。
- 縮小畫布不會縮小智慧型物件內的原始素材。
- 曾用使用者約 6 GB 的 PSB 實測成功，但未逐項驗收所有進階效果，不得宣稱完全相容。

## 2026-12-23 新增與修正

- 已完成且設定沒變的檔案不重複處理；按鈕顯示「處理中 2 / 12」，分頁標題顯示進度。
- 檔案可拖到頁面任何位置（PSD 分頁除外），也可貼上截圖；處理中離開頁面會先詢問。
- 動態 PNG（APNG）會說明原因並拒絕，避免變成單張圖片。
- HEIC／HEIF 轉 JPG、記住設定、完成後自動下載。
- 手機加入檔案後，主要按鈕固定在畫面底部。
- FFmpeg 工具存入瀏覽器快取，不必每次重新下載。
- 移除公開的 `psd-lab*.html` 與 `/p2/` 預覽頁。v12.2 保留於 `tests/fixtures/` 供測試使用。

## 程式位置

- `index.html`：四個分頁的結構與說明文字。
- `src/main.js`：分頁、清單、設定、處理流程、下載。
- `src/engine.js`：Canvas／FFmpeg 編碼。`src/engine-cache.js`：FFmpeg 工具快取，網址帶套件版本。
- `src/still-encode.js`、`src/image-worker.js`：靜態圖片解碼、縮小與 JPG／WebP 編碼，可同時處理多張；共用 `src/psd-pool.js` 的排程。
- `src/image-output.js`：決定各圖片的輸出格式。`src/heic.js`、`src/heic-worker.js`：HEIC 解碼、色域與背景執行。
- `src/saved-settings.js`：localStorage 設定，讀取時會驗證。不記 SVG 寬度、檔名與媒體。
- `src/gif-optimizer.js`、`src/search.js`、`src/limits.js`、`src/archive.js`、`src/svg.js`、`src/elapsed.js`。
- `src/psd-engine.js`、`src/psd-ui.js`、`src/psd.css`：PSD／PSB。`src/psd-pool.js`、`src/psd-worker.js`：PSB 圖層色版的多核心處理，最多 6 個同時進行；無法啟動時改回單線，輸出必須與單線逐位元相同。
- `src/settings.css` 在 `src/style.css` 之後載入，兩者有重疊規則，修改前先確認優先順序。

## 容易踩到的地方

- 單選鈕會先觸發 `input` 再觸發 `change`。在 `input` 時呼叫 `sync()` 會把影片輸出的 GIF 選項改回 WebP，曾造成正式站錯誤。
- 網站字型只包含用到的字。新增含中文介面文字的檔案時，要加進 `scripts/prepare-fonts.mjs` 的清單，否則會混到系統字型。
- `settings-controls` 固定 280px，讓四個分頁的按鈕在同一高度，測試會檢查。
- WebP 動畫使用整體編碼、先試無損；GIF 候選都從原始來源產生。不要退回逐影格或累積轉碼。
- FFmpeg 與 HEIC 解碼器有 GPL／LGPL 授權，調整時保留 `THIRD_PARTY_NOTICES.md` 與 `public/engine/NOTICE.txt`。

## 驗證與發布

1. Node.js 22。`npm ci`、`npm test`、`npm run build`。首次建置需要網路下載字型。
2. 部署前介面檢查：先執行 `npm run build -- --base=/media-press/`，再執行 `node scripts/verify-ui.mjs`（需要 Playwright Chromium）。內容包含四分頁版面、GIF 選項、自動下載與 PSB 佇列。部署流程限時 90 秒。
3. 推送到 main 後，確認「Deploy Media Press to GitHub Pages」成功，再打開網站確認。
4. 不提交 `node_modules`、`dist`、產生的引擎與字型、截圖、私人媒體或憑證。

## 尚未驗證

- HEIC 只用合成檔案在桌面版 Chrome 測過，沒有測真實 iPhone 照片。
- 2026-12-23 的更新沒有用真實大型 PSD／PSB 與 Photoshop 重新驗收。當天 PSB 改為多核心處理：673 MB 合成 PSB 於 2 核心環境，50% 為 10.6→8.1 秒、37% 為 12.3→9.1 秒，輸出逐位元相同。使用者 2026-12-24 以 6.04 GB、10500 × 13200 px 的 PSB 縮小 50%、300 DPI 實測為 1 分 42 秒，輸出 1.02 GB（多核心前最快紀錄為 3 分 22 秒、72 DPI）；尚未回報 Photoshop 驗收結果。
- Safari 與 Firefox 沒有完整測試。
