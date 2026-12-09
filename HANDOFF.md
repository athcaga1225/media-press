# Media Press／小一點交接

更新日期：2026-12-09（Asia/Taipei）。本文件描述已完成、已驗證的狀態；PSD／PSB 僅有分頁，尚無處理功能。

## 接手入口

- 正式網站：https://media-press-ad2.athcaga357.chatgpt.site/
- 私人 GitHub：https://github.com/athcaga1225/media-press
- 分支：main。
- 本次功能交接基準 commit：4ce5952fc7d8083b59fd668980acc7f86a5cd4a0。
- 正式網站為 Sites 第 21 版；部署結果 succeeded。
- Sites source commit：b33b29a5ef8905ba9ba1ee4b8da91ffae97130e8。
- Sites project_id：appgprj_6b04f91171708191a7d780bda3bdf237。
- 此專案與 LocalDriveManager 無關，勿修改或推送到該儲存庫。

先讀本文件、README.md、DESIGN.md。GitHub 是程式碼交接來源；開工前檢查工作區、遠端 main 更新，不覆蓋他人修改，不 force push。完成修改與必要驗證後同步 GitHub 和既有正式網站，除非使用者明確要求僅本機。

## 使用者已確認的產品規則

1. 指定檔案大小時保留原始像素尺寸、影格率與完整片長；無法達標就明確提示，仍可下載本次最小結果。不得自動縮放、降 FPS、裁切或偽造大小。
2. KB／MB 使用十進位。快捷值是 150 KB、400 KB、1 MB；預設目標仍為 400 KB。
3. 圖片有「指定大小」與「不指定大小」。切換時版面與操作按鈕盡量不移動。
4. 批次不設固定 10 檔限制，逐檔處理。保留原檔名；轉檔只替換副檔名。多檔下載提供 ZIP，重名放到不同資料夾，不擅自加 -small 等字尾。
5. 所有現有壓縮／轉檔在瀏覽器處理；不把使用者媒體上傳至本站伺服器。讀取外部 SVG 網址會向該來源發出請求，受 CORS 限制。
6. 影片 MP4／MOV 單檔 500 MB，圖片 100 MB，SVG 5 MB。上限不是所有檔案必能成功處理的保證。

## 目前四個分頁

| 分頁 | 實際狀態 |
| --- | --- |
| 壓縮檔案 | JPG／PNG／WebP／GIF／MP4 指定目標大小；圖片另可不指定大小 |
| 影片轉 WebP／GIF | MP4／MOV 輸入，動畫輸出不含音訊 |
| SVG 轉 PNG | 上傳或公開 HTTPS 網址；可調寬度、倍率、透明／白底 |
| PSD／PSB | 獨立說明頁，明確標示「尚未開放」；無選檔、縮小或輸出功能 |

### PSD／PSB 待辦與限制

使用者希望處理十多 GB 的 PSD／PSB，允許調尺寸／解析度，目的為降低開啟文件時的記憶體需求；需要保留可編輯圖層、文字和智慧型物件，且不依賴已安裝 Photoshop。

這不是已實作功能。現有頁面只列出需求與未開放狀態。不得把第四個分頁、示意介面或純檔案壓縮稱為已支援 PSD 縮小。

尚未建立或驗證本機處理程式、分塊／磁碟暫存架構、PSD／PSB 相容讀寫或大型真實檔案測試。接下來應先做獨立技術可行性驗證，再決定產品整合。特別驗證圖層、文字、遮色片、智慧型物件和嵌入素材的可編輯性與外觀，保留原檔，另存新檔。

單純調 DPI 且不重採樣，或只改 ZIP／RLE 儲存壓縮，不等於降低解碼後的記憶體需求。縮小畫布也可能保留智慧型物件內的大型原始素材。超過 2 GB 的可編輯文件通常需輸出 PSB。這些是架構評估，不能當成現有程式的能力。

## 最新設計要求，請勿退回舊版

- 桌面最大寬 1120px，工作區左側為上傳區＋檔案清單，右側為設定。
- 桌面三個處理分頁的上傳框固定 150px，高度一致；圖示、標題與格式說明垂直排列且置中。先前 104／132px 左對齊橫排已被取代。
- 主標題「圖片壓縮與格式轉換」包含 span，letter-spacing 為 1px。
- 「壓縮方式」「輸出格式」「目標大小」「輸出寬度」「倍率」「背景」等同層標籤統一 14px、600、line-height 1.5、下間距 10px。
- 輸入／選擇欄位文字 16px，主要欄位高 54px、圓角 10px、框線 #dbe2ef。次要說明保留較小層級，不要把所有文字硬改成一個尺寸。
- 三個處理分頁的主要按鈕位置一致：settings-controls 保留 360px，摘要靠底，操作按鈕在其後。桌面 1340／1000／800px 寬已比對按鈕 y 座標一致。
- SVG 網址是上傳框外的獨立一列；完整顯示標籤、輸入、讀取按鈕與提示。不得恢復 source 的 max-height:45%／overflow:auto 裁切。
- 桌面整頁使用 100dvh，footer 在底部，文件本身不捲動；清單／右設定可內捲。極矮桌面允許左工作區內捲，保證操作可到達。
- 手機 <=720px 自然上下排列和頁面捲動。上傳區維持手機原有排版，150px 規則目前限桌面；四分頁標籤列可橫向捲動。
- 整個上傳框可點選選檔；互動元素不誤觸選檔。處理／打包時鎖定。
- Pointer 和 Command／Ctrl／Alt 操作不顯示藍色外框；Tab／方向鍵保留單一 2px 焦點提示。不得恢復粗重或重疊外框。
- FAQ 已移除，不要重加大量說明；處理說明留在右側收合。

## 實作位置與注意事項

- index.html：四分頁、上傳／清單、共用 settings-controls、獨立 PSD 狀態頁。
- src/main.js：模式切換、檔案清單、設定、處理流程、下載與鍵盤焦點。模式順序 compress、convert、svg、psd，Home／End／左右方向鍵需涵蓋四頁。
- src/settings.css：目前工作區與設定樣式；在 src/style.css 後載入。style.css 留有較舊的全域／ID 規則；同角色樣式修改須檢查 specificity，尤其 constraints-group #output-field>.field-label 曾蓋過共用字級。
- src/engine.js：Canvas／FFmpeg／WebP 編碼。FFmpeg 資源以 BASE_URL 組合，保留 GitHub Pages 子路徑修正。
- src/gif-optimizer.js：Gifsicle 候選搜尋與取消。
- src/svg.js：受限 SVG 解析／網址／PNG 輸出。
- src/archive.js：ZIP、原名保留及重名資料夾。
- src/limits.js、src/search.js：輸入限制、目標 bytes、品質搜尋。

WebP 使用 libwebp_anim 整體動畫編碼，先試無損再搜尋品質；勿退回逐影格完整畫面編碼。GIF 候選從原始來源獨立生成，避免累積轉碼損失；並不保證同容量優於所有工具。500 MB 大影片使用 WORKERFS 按需讀取，仍受解碼及輸出記憶體限制。

## 開發與本次驗證

Node.js 22、npm。npm ci 後 npm run dev；正式建置 npm run build。predev／prebuild 自動準備引擎與字型，初次字型下載需要網路。合成測試素材即可，不讀私人媒體。

本次最後功能變更實際執行：

- npm test：15／15 通過。
- scripts/upload-hierarchy-qa.mjs：字級／粗細／標籤間距、欄位幾何、150px 上傳框、三模式主要按鈕對齊、1px 字距、四分頁鍵盤切換、Command 外框與手機寬度。
- scripts/fields-svg-qa.mjs：三模式輸入字級，三種桌面尺寸 SVG 網址完整顯示，網址互動與整塊點選選檔。
- scripts/height-qa.mjs：空／7／30 檔、結果、預覽、收合說明、ZIP；九種桌面尺寸頁高、footer、短視窗可達性與手機重排。
- npm run build 與 git diff --check 通過；實際檢視三模式及 PSD 截圖。
- GitHub commit 4ce5952 的 Test and build 成功；GitHub Pages workflow skipped（私人 repo 的預期條件）。

上面的瀏覽器腳本需另啟動本機 5174 預覽，並使用已安裝的 macOS Chrome。截圖輸出在忽略的 .playwright/。本次未重跑全部歷史編碼品質腳本，未使用使用者的原始 MOV 比對 ezgif，未測真實十多 GB PSD。勿將舊測試結果當作這次驗證。

## 發布與來源同步

GitHub 與 Sites source 是不同 Git 歷史。不要把 Sites checkout 的 Git 歷史直接推到 GitHub main，也不要以舊 Sites source 蓋掉 GitHub 更新。

1. 先讀 GitHub main 並核對需要保留的更新，檢查工作區乾淨與未提交修改。
2. Sites 修改依 Sites skill：get_site 核對既有公開 audience，取得短效來源寫入憑證，以 source helper 開啟，再編輯／驗證／建置／保存／發布。憑證只放記憶體與 stdin，不寫進檔案或輸出。
3. 保留既有 project_id／正式網址／公開網站與私人原始碼設定。Sites 的 .openai/hosting.json 是部署識別，GitHub 則忽略 .openai/。
4. GitHub 同步以最新 main 為父提交／base tree，保留既有檔案，使用 expected SHA 檢查和非 force 更新。可用連接器；不覆蓋未知更新。
5. 確認發布 succeeded 與 GitHub Test and build；回報網址、實際檢查與尚未完成事項。
6. Pages workflow 與 index.html 的 %BASE_URL%、引擎資源 BASE_URL 支援已存在，請保留。私人 repo 不靠 Pages 發布，正式站仍為 Sites。
7. 不提交 node_modules、dist、生成引擎／字型、截圖、快取、私人媒體或憑證。停止自己啟動的預覽服務。

本次交接文件同步 GitHub，不變更網站程式；正式網站仍維持已驗證的第 21 版。
