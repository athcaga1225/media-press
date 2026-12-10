# Media Press／小一點 — PSD / PSB 開發交接（最新）
更新：2026-12-10 Asia/Taipei。這份文件優先於舊 HANDOFF.md 中過期的部署、PSD 與 UI 資訊；其餘既有產品規格仍應閱讀原文件及最新程式碼。

## 接手入口
- GitHub（已公開）：https://github.com/athcaga1225/media-press ，main。
- 使用者目前驗收正式站：https://athcaga1225.github.io/media-press/
- 獨立 PSD 實驗頁：https://athcaga1225.github.io/media-press/psd-lab.html?v=11.1
- 目前程式：public/psd-lab.html（單一 HTML，內含 CSS / JS）；V11.1 commit 411cc2ba88d513ebdcc7d877089331ef832f71ae，blob 1a7b12c7879ea2071731dd0245435b9bec142c12。Test and build、Deploy Media Press to GitHub Pages 均已成功。
- 舊 Sites 部署並非本輪同步目標，不要覆蓋 GitHub 最新版本。正式首頁第四分頁仍為尚未開放；這輪僅修改獨立實驗頁與交接文件。不要把實驗頁視為正式版。
- 先讀本文件、HANDOFF.md、DESIGN.md、README.md、index.html、src/settings.css 與 src/main.js。開工前核對最新 main、用 blob SHA 更新檔案，禁止 force push，勿修改其他專案或既有功能。不要提交客戶檔案、測試 PSD/PSB、憑證。
- GitHub Pages Vite 將 public/ 下獨立 HTML 複製到 dist。變更後確認部署成功、頁面版本與 cache-busting URL，再通知使用者測試。不要只承諾開發、不實際交付。使用者不希望每個小步驟都要說繼續；盡可能集中工作，必要時才請其實測。使用者曾拒絕轉 Work/Codex 進行本項目。

## 產品目標（已確認）
印刷輸出稿轉數位工作檔：實際降低像素尺寸、開啟時記憶體負擔，保留可編輯文字、圖層、群組、智慧型物件、遮色片、向量、效果和構圖。客戶常提供 100×150 cm 300 DPI 或更大看板，其中背景智慧型物件原始素材可能達 200×300 cm；單純縮小畫布或改 DPI metadata 沒有充分達成目的。深度縮小應同步處理內嵌點陣素材、變形、巢狀文件；向量/PDF 等不應任意點陣化。不可覆蓋原檔、不可為了輸出成功而刪除未知資訊或偷偷扁平化。瀏覽器本機運算，無須安裝 Photoshop/本機 helper，不上傳客戶檔案到伺服器。目標十多 GB PSB，但沒有真正十多 GB 文件的完整輸出驗證；不能宣稱支援。
- 單位順序 **% → cm → px**，預設選 %，100%，原始寬高，原始 DPI（缺值 fallback 72）。
- px/cm 寬高並排、皆能輸入、保持比例；百分比只顯示縮放比例。切換單位維持目前輸出像素尺寸。DPI 自訂與 72/150/300 快捷。px/% 時 DPI 只影響實體尺寸，不額外縮放；cm 依 DPI 換算。避免主動放大低解析度素材。這些預設於 V10.9 已改，需持續回歸測試。
- 正式 UI 沿用網站整體調性，不直接搬實驗頁。左拖曳、檔案清單/結果，右輸出尺寸/DPI/CTA，進度整合至清單，經過時間/合理 ETA/取消，錯誤有可理解提示；不顯示圖層名稱、通道、OPFS 等開發資訊。先提供 UI 預覽驗收，再整合；不得影響前三頁。
- 既有正式站：1120px max width、桌面固定 100dvh 不整頁捲動、內部清單及右欄可捲動，極矮可達性，手機 <=720px 自然捲動。上傳框桌面 150px 置中，標籤 14px/600，輸入16px/54px/10px radius/#dbe2ef，主藍 #315fe9，停用 #9a9ea4 白字；最新 settings-controls 桌面 260px、矮視窗250px（舊 HANDOFF 360px 已過時），共用 CTA baseline。intro 24px 上下，主標及拖曳標題 letter-spacing 1px。四 tabs 600，active #315fe9/inactive #a3a3a3，PSD / PSB 處理。說明常開，SVG 說明13px #445167，倍率1x/2x/4x；壓縮預設150KB、影片轉換400KB。以實際 CSS/HTML 為準，不回退已驗收調整。

## 實際驗證與樣本
A：使用者提供 未命名-1.psd，約57.45 MB、640×1280、72 DPI、RGB 8-bit、77 筆圖層結構。33 智慧型物件標記、8 文字、5 點陣遮色片、12 效果，32 筆內嵌素材（27 PNG、3 PSB、2 PDF），內嵌資料約26 MB。V7 Python 實驗替換3份內嵌PSB 1440×2880→720×1440，母畫布不變，使用者確認成功。V9 Python 深度實驗輸出320×640、約22.48 MB，使用者 Photoshop 初步確認無明顯問題。V10.1 HTML 瀏覽器版使用者明確確認輸出可編輯且智慧型圖層內部也有縮小。以上是單份樣本初驗，不代表所有進階格式、重新渲染、色彩一致性完整驗收。舊對話產物若未自動取得，從 Library 或前對話找，不要假設本機路徑仍存在。當前瀏覽器程式已在 GitHub，無需依賴舊 Python。
B：使用者 Mac 上真實約6 GB PSB（未上傳；不需特地提供12GB）。323 筆圖層記錄、1460 通道記錄。V10.2 資訊讀取成功；V10.3 最大單一 RGB 通道 10500×13200→5250×6600，輸出34.65MB，OPFS 暫存及清除成功。V10.8 HTTPS 完整通道測試（50%）使用者實測原文：
「完成：702 個像素通道；略過 0 個；暫存 7292.46 MB。 尚未產出完整文件；測試暫存已清除。 來源讀取 912 次；快取命中 3790608 次；重試 0 次。」
702 是實際縮小非空通道數，1460 包含其他/空通道記錄；不可說1460個非空通道均縮小。7.29GB 是 RAW 暫存，不是最終容量。完整 PSB 輸出未通過驗收。
V10.9 6GB 相容性報告（原文）：
「目前完整輸出仍受限制：遮色片：168；進階標記：shmd × 323, fxrp × 323, curv × 42, hue2 × 19, blnc × 11, selc × 3, clrL × 1, levl × 9, brit × 2, CgEd × 2, phfl × 3, lfx2 × 11, lrFX × 14, PlLd × 8, SoLd × 8, vscg × 6, vsms × 6, vowv × 6, vogk × 6, vstk × 6, TySh × 18, lfxs × 3；存在額外全域區段；含額外圖層通道；合成預覽壓縮格式：1」
V11.0 輸出預檢中止「全域遮色片不支援」。V11.1 修改後使用者回報「有在處理 但時間緩慢」。**V11.1 50% 輸出已成功產出實驗 PSB；Photoshop 驗收仍待確認（詳見文末最新更新）。** 不改動該頁，不要求重跑，先接收完成結果或錯誤全文，若有輸出在 Photoshop 驗收尺寸、構圖、文字編輯、遮色片/向量/圖層效果、智慧型物件開啟與編輯後儲存重新渲染。V11.1 大型母 PSB 保留原始內嵌素材，絕非完整深度縮小。輸出可能比原始更大；不能稱正式完成。
其他：12 GiB 稀疏合成資料過去僅驗證大檔結構/位址讀取，不是真實像素處理；瀏覽器 OPFS 已由6GB真實測試驗收。使用者 MacBook Pro M3 Pro 16GB，注意空間與 RAM；不應以移除容量上限取代分段架構。

## 程式結構與重要歷史 bug
public/psd-lab.html：
- analyze(file): slice 分段讀 PSD/PSB header、DPI resources、layer info、通道 offsets、附加標記、全域 lnkD/lnk2/lnk3/lnkE 內嵌素材候選。
- processPSD: 小型母 PSD 路徑（RGB 8-bit 三通道、128MiB、主畫布16MP、單像素區段32MP；以實際程式限制為準）。decode/resize/zip、pngResize、resizeSimplePSB、patch、sourcePatch；內嵌 PNG 與簡單單層 PSB 替換；保留不支援 PDF、濾鏡或其他素材，會有 warnings。不要重寫已驗收路徑，修改共用 helper 必須回歸。
- cachedSource: 2×8MiB LRU cache，有限次 retry。scanLarge: 讀取圖層記錄、原始通道長度與 offset；單個 extra 讀取上限4MiB。streamPlane: RAW/RLE/ZIP/ZIP Prediction 8-bit 逐列解碼與 area resize；float64 累加；OPFS 4MiB 緩衝。largeBatch: 全部通道依序、暫存，輸出 PSB via OPFS；compositePlanes 支援 RAW/RLE；patchLargeRecord 處理部分進階標記；validateGlobalMask 保留合法非零全域遮色片。V11.1 支援部分普通遮色片與36-byte雙遮色片；實際其他長度需正確解析，不得盲目略過。
- 歷史 SecurityError：「It was determined that certain files are unsafe for access within a Web application, or that too many calls are being made on file resources.」定位 navigator.storage.getDirectory()。V10.7 改 HTTPS GitHub Pages + OPFS 建立、寫入、讀回、清除預檢；解決該環境問題。不要回退 file:// 測試。
- 歷史 RLE 表格式：PSB layer channel length 8 bytes，RLE row length 4 bytes；PSD 分別4/2。V10.8 修正 streamPlane(...,s.ls/2,...); 2/4-byte獨立合成測試通過。初次使用者仍見舊錯誤是舊版快取，強制更新後完成6GB通道測試。網址 query 不能代替核對實際版本與 deployment。
- V10.9 加入取消、已處理時間、原始尺寸預設、相容性預檢。**目前 preflight 按鈕仍採 V10.9 舊的嚴格規則，未跟 V11.1 輸出 guard 同步，不能當成 V11.1 能否輸出的可靠判斷。** 需將預檢與實際 output guard 共用，避免重複維護。
- V11.0/11.1：全域附加資料分段原樣複製，未做大型智慧型物件內部縮小；RAW 輸出、尚未 ZIP 壓縮；RLE composite 需先依所有 planes 共用列長度表拆分，再逐通道處理。部分向量、舊/多重效果、智慧型濾鏡、shmd、其他資源、全域資料只保留或部分換算，不能保證構圖與重新渲染一致。validateGlobalMask 驗證長度/opacity/kind/尾部填充，再保留原始資料；0/13/16-byte synthetic test 通過。V11.1 JavaScript 語法與 GitHub 現有 build 測試通過，並非完整 PSB Photoshop 驗收。

## 下一步（依實際結果，不要重做已完成測試）
1. V11.1 已成功產出實驗 PSB；等待 Photoshop 驗收結果，不要要求他重跑全部通道。若錯誤，先定位階段/通道/metadata，補測試再改。若輸出完成，請 Photoshop 驗收原始文件 vs 縮小版，包括智慧型物件內原始尺寸目前應保留、可編輯及重新渲染是否正常。
2. 效能與容量：逐列數百萬次 cache hit 仍有 JS async/複製成本，評估區塊化解碼/縮放、Worker、WASM、ZIP stream 編碼（每通道長度回填或 spool，合成預覽依 PSD/PSB 規格），限制同時運算記憶體，合併 OPFS writes；避免每列直接寫 OPFS，加入加權進度/實際 elapsed/ETA（不同通道大小不一）、取消及 finally 清理、可用空間檢查。RAW 中間量7.29GB，輸出同時另存可能再吃數GB，必要時減少雙重 spool。先用合成 PSD/PSB fixtures 測試 RAW/RLE/ZIP、遮色片、群組、重複/外部連結、奇數尺寸、截斷、取消、故障清理；不要把 npm test 原三頁的通過當作新引擎測試。
3. 大型 PSB 深度縮小：解析 lnk 區段與 embedded record 64-bit 長度、素材識別碼對應 PlLd/SoLd，安全更新尺寸/內部 transform/warp，維持共享素材 ID；小型 PNG/簡單 PSB 路徑可沿用但不能整份6GB讀入。巢狀 PSD/PSB 分段遞迴，保留向量、外部連結、未知項目並明示限制；實際驗證智慧型物件編輯後渲染。注意 PNG/PSB 內嵌資源可能很大，限制解碼記憶體。不要以保留大型內嵌素材的版本宣稱深度縮小完成。
4. 完整可編輯 PSB 語意與視覺相容性：修正遮色片變體、舊/多重圖層效果、文字描述符、向量、shmd/全域資料及資源座標，確認輸出每一區段長度、通道數/圖層數、metadata 解析、色彩/透明度、合成預覽；不能只看合成預覽或檔頭讀取。確認尺寸 %/cm/px 與 DPI 連動、取消安全。以 Adobe 官方格式規格與實際 fixtures 為準。
5. 核心成熟後獨立正式 UI 預覽，使用者驗收再合併。正式前三頁壓縮、影片轉 WebP/GIF、SVG→PNG 的 CSS、JS、設定、下載等不可破壞。正式頁不顯示技術診斷；除錯可留獨立 lab。 
6. 交付時說清楚實際提交、部署、實測結果與限制，不承諾背景執行。使用者偏好直接執行，不要反覆請他回覆「繼續」，也不要只交付規格。

## 2026-12-10 最新實測更新：V11.1 已產出大型 PSB
使用者回報 6 GB 真實 PSB 50% 測試完成：「完成：702 個像素通道；略過 0 個；暫存 7292.46 MB。 已輸出實驗 PSB。」輸出警告原文：「下載後請使用 Photoshop 驗證。輸出暫存保留至下次大型測試。舊式圖層效果未換算；向量描述符僅部分換算；多重圖層效果 lfxs 尚未換算；內嵌智慧型物件原始素材與全域資料暫保留；部分向量及圖層效果未完整換算，僅限實驗驗收」。此為瀏覽器完整文件產出成功，不等於 Photoshop 開啟/編輯驗收通過；最終 PSB 容量、畫面與重新渲染尚未知。下一步為 Photoshop 開啟、尺寸、構圖、文字/遮色片/向量/效果及智慧型物件可編輯性確認。智慧型物件內原始素材目前仍保留。不要要求再重跑全部通道測試。

### 新增正式功能要求：硬碟容量安全
使用者詢問本機容量不足是否能正常處理。RAM 與 SSD/OPFS 配額不同；容量不足無法保證成功。6 GB 實測中間 RAW spool 7292.46 MB，重建期間同時保留 spool 和輸出，下載亦可能需要額外空間。正式版必須在運算前估算暫存及輸出峰值、查詢 navigator.storage.estimate()（僅估計 origin quota/usage，不能保證實體磁碟剩餘量）、處理 QuotaExceededError 與寫入失敗、壓縮通道資料、減少重複 spool，提供可理解提示/取消與安全清理。輸出 Blob/OPFS 檔案須保留至下載可安全完成，不可提前刪除；提供明確手動清除及下次處理前清除，處理失敗/取消清理自己的暫存。不宣稱低容量一定能運作。使用者 MacBook Pro 512 GB SSD、16 GB RAM。

### 持續交接規則
使用者要求每一次實際開發、修正、驗收都同步更新本 PSD-HANDOFF.md（持續維護最新狀態、實際提交及部署、實測與限制、下一步）。不要等對話滿才更新。交接文件優先於舊 HANDOFF.md 的過期資訊。此次只更新文件，未修改 V11.1 引擎。

### 產品核心目標修訂：低剩餘硬碟容量使用情境
使用者確認：目標族群包含因硬碟／Photoshop 暫存磁碟不足而無法開啟原始 PSD/PSB 的人；若本工具也因大量額外暫存而無法使用，即失去核心價值。低額外 SSD 占用與 Photoshop 相容性、大型智慧型物件深度縮小同列 P0，不是僅增加容量警告的次要改善。架構目標為分段讀取、逐通道縮小、立即壓縮、直接分段寫入或回填最終輸出，避免完整 RAW spool 與輸出並存；盡量讓峰值額外磁碟占用接近最終輸出大小（尚未達成，不保證）。應測量實際峰值、含下載複製與 OPFS 寫入暫存的額外占用，並分別驗證 RAM 壓力及 SSD 空間不足情境。若瀏覽器能力限制不能達成，需如實評估直接寫入外接磁碟、原生或雲端等替代架構及隱私、相容性、安裝與費用取捨，不盲目承諾。當前 V11.1 未修改；Photoshop 驗收尚待回報。

## V11.2 新引擎與自動測試（2026-12-10）
獨立測試頁 public/psd-lab-v112.html，初始 commit df7676a39e26795ace8e9d396d361ad7bfa3ae6b；V11.1 原頁及正式首頁保持不變。directPSB 改用單一 OPFS 輸出、逐通道 ZIP 串流、固定大小圖層記錄回填與合成 ZIP；不再建立完整 RAW spool。內嵌 PNG / PSD / PSB 有實驗性遞迴替換，未支援素材保留並警告，巢狀子 PSB 仍需短暫獨立輸出。已修復 V11.1 小型 PSD 路徑誤插入 output 變數的問題（僅 V11.2 新頁修復）。新增 tests/psb-direct.test.js，commit 2b7b3b8abd56215414765424830bbc4096cb86fb，由現有 npm test 執行 RAW/RLE、ZIP 解碼、尺寸/DPI、遮色片、單一檔案寫入、取消清理及小型 PSD 回歸。CI 結果尚待確認；mock OPFS 不代表真實 SSD 峰值，內嵌素材替換尚未有完整 fixture，Photoshop 驗收與 6GB 真實測試未完成。P0 不可結案。V11.1 使用者已成功輸出，仍未回報 Photoshop 開啟結果。下一步讀取 CI 日誌修復測試，加入巢狀素材 fixture、真實瀏覽器 OPFS 測試、配額預估與安全清理；不要只做語法檢查或要求使用者重跑。

### V11.2 CI 驗證更新
已讀取 0eef523bbd82c4d699c105ab21fc593df2b7b227 的 Test and build 日誌，19/19 通過、0 失敗；新加四項 RAW/RLE→ZIP、遮色片、單一 mock OPFS 檔案、取消、小型 PSD 回歸皆通過。部署成功。新增巢狀 PSB 內嵌替換及 linked block 長度回填合成測試，commit 083be31fd04d3e602f2af11f86b2d00b429c0c3d，該新增測試結果尚未確認。測試素材為人工合成描述符，不代表 Photoshop 真實相容性。仍待真實 OPFS 磁碟峰值及大型素材深度縮小驗收。正式首頁及 V11.1 不變。

### V11.2.1 實測準備
083be31fd04d3e602f2af11f86b2d00b429c0c3d CI 日誌確認20/20通過，巢狀 PSB fixture 替換與清除亦通過，部署成功。V11.2.1 commit 81139e58fe123dc7a3fd459f62cc5a1ef995a8b7 新增 ZIP/ZIP prediction 合成預覽串流讀取、輸出手動清除、quota/未壓縮參考量及重複素材 ID 安全限制。新增重複縮小 ZIP 輸出回歸測試，CI 尚待結果。正式測試網址 https://athcaga1225.github.io/media-press/psd-lab-v112.html?v=11.2.1 ，確認版本。P0 仍需使用者用真實大型 PSB 執行及 Photoshop 開啟、編輯、重新渲染驗收；合成測試不等同 Adobe 相容性。低硬碟占用尚無真實峰值；quota 非實體磁碟可用容量保證。巢狀 PSB 仍需短暫子輸出。未支援素材保留，不能宣稱全數深度縮小。

### V11.3 效能為 P0（2026-12-10）
V11.2.1 真實6GB 50%測試使用者回報「速度比上一版慢很多」，截圖 4分43秒、圖層12/323、ZIP通道57/1460、3.3%；進度按通道計非耗時權重，不外推總時間。建議停止該輪。P0 新增處理速度，不可為減少磁碟占用犧牲實用效能。獨立 V11.3 public/psd-lab-v113.html commit 80145c7673bd0238f7ba3d5e417490921eaab6a3：ZIP 輸入合併成1MiB chunks、像素來源1MiB讀取視窗（循序 virtual ZIP composite 保留逐列讀取）、精確50%快速分支、一般比例水平權重預算、減少 event loop yield 次數。保留 directPSB 單一輸出、遞迴素材、取消及手動清除機制。新增測試 e918df6d60afba6e375c566a5ef91ca157fcdc9e，檢查4096次列輸入只需4次壓縮寫入，及多種比例與參考像素比較；容許浮點 rounding 相差1。測試與部署尚未確認，勿宣稱已加速實測。網址 https://athcaga1225.github.io/media-press/psd-lab-v113.html?v=11.3 。V11.2.1、V11.1、正式首頁不變。下一步確認 CI 真實結果，建立計時 benchmark、真實瀏覽器 OPFS 測試與6GB效能驗收；P0仍未結案。

### V11.3 真實效能初步回報
CI 23/23 通過（0e9a985bfdd62ce8d9b14deda38ae265ee9316fd）。使用者於同一大型 PSB 測試回報「塊蠻多的 50%兩分鐘」，按語境暫理解為約2分鐘達50%處理進度，相較 V11.2.1 4分43秒僅3.3%明顯改善；並非完整計時或精確加速倍數。目前 V11.3 正在執行，不修改引擎；等待最終輸出時間、容量、素材縮小/保留數及 Photoshop 驗收。P0仍未全部完成。


### V11.3 真實大型 PSB 完成輸出（2026-12-10）
使用者回報：「完成：702 個像素通道；略過 0 個；RAW 中間暫存 0.00 MB。 已輸出實驗 PSB 1005.01 MB；縮小內嵌素材 1；保留 0。已處理 2 分 52 秒」。原始約6GB、50%縮放，輸出約1.005GB（約減少83.2%，原始容量為估計）。相較 V11.1 RAW spool 7292.46MB，V11.3 已成功省去完整 RAW 中間檔；實際峰值磁碟占用、OPFS/下載複製及子檔暫存仍未量測，不可宣稱總暫存為零。內嵌計數1/0僅代表程式處理回報，不足以證明所有8組智慧型物件均深度縮小；需核對素材 ID/實際內部尺寸。使用者現在準備下載並以 Photoshop 驗收，先保留 OPFS 輸出至下載完成，勿清除暫存。引擎不修改。效能及大型輸出取得實測成果，P0仍待 Photoshop 構圖/編輯/重新渲染、所有素材覆蓋率及低磁碟峰值驗收。


### V11.3 Photoshop 驗收失敗；V11.4 隔離診斷
使用者下載 1005.01 MB V11.3 後，Photoshop 回報：「無法開啟『TSM_1-Sheet-27x40-Intl_Ring_FIN06_SLF-v11.3.psb』因為檔案和此版本的 Photoshop 不相容。」不可將 P0 或大型 PSB 相容性視為通過。實際失敗原因尚未知；自身 analyze/CI 結構驗證不足以代表 Photoshop。V11.4 獨立頁 public/psd-lab-v114.html commit a0855e75e37fc3af70ed166c4992f47266172e07：保持圖層 ZIP 及快速運算、零完整 RAW spool，合成預覽改為來源相同 RLE（全通道列長表回填）；預設勾選保留內嵌素材，先隔離兩個可能差異。此為診斷版，不代表已修復。新增 PackBits 回歸測試。若仍不相容，需比較 V11.1 Photoshop 是否可開（尚未驗收）、原始與輸出長度/圖層資料、資源及全域附加區段；逐步隔離圖層壓縮及描述符。不可直接用失敗的 V11.3 重新縮小替代原始檔。V11.3 與正式站保持不變。V11.4 CI、部署和 Photoshop 尚待驗證。測試頁 https://athcaga1225.github.io/media-press/psd-lab-v114.html?v=11.4 。


### V11.4 真實 Photoshop 首次開啟成功（2026-12-10）
CI 24/24 全數通過（3edeeb2b986d54899cdafa01bbae88870860a108）。使用者依診斷流程使用原始約6GB PSB、50%縮放、預設保留內嵌素材，回報速度較V11.3慢約一倍但可接受，隨後回報「成功了」，依前文理解為 Photoshop 正常開啟輸出。尚未取得確切輸出容量、總耗時、圖層及視覺驗收結果。V11.4 設為相容性基準，保留獨立頁不覆寫。RLE 合成預覽及保留內嵌素材同時變更，尚無法確定 V11.3 失敗的單一原因。下一個隔離測試應維持 V11.4 RLE 合成預覽及其他全部設定，只取消保留內嵌素材勾選，確認深度縮小是否仍可開啟；先確認現有成功文件的文字/遮色片/效果及智慧型物件可編輯。P0 大型檔案開啟取得實測突破，完整可編輯性、深度素材及實際磁碟峰值仍未結案。正式站不變。


### P0/P1 優先級調整提案（2026-12-10）
使用者詢問智慧型物件深度縮小是否必要。建議正常縮小預設保留智慧型物件原始素材，深度縮小移為 P1 選用功能（此為提案，尚非使用者確認定案）。若內嵌素材占主要容量，保留可能限制縮檔幅度，需依實際輸出大小決定。保留 V11.4 已開啟成功的基準。P0 集中驗收圖層/文字/遮色片/圖層效果可編輯、視覺正確、實際磁碟峰值及可接受速度；深度縮小獨立隔離測試，不阻塞基準但不宣稱已完成。下一步核對 V11.4 真實輸出容量、完整耗時及 Photoshop 視覺與編輯結果，再評估是否需要深度縮小。未修改任何引擎或正式網站。


### V11.5 P0 驗收候選（2026-12-10）
依使用者要求集中結束 P0，智慧型物件深度縮小移至 P1，不再作為核心結案門檻。V11.4 已成功開啟的頁面保持不變。V11.5 commit c042fdc2cc8e20a17be169de75bbccf342b4f797：預設完整逐段複製全域素材區（避免重寫保留素材的長度與 padding），固定保留智慧型物件，維持圖層ZIP與合成RLE；獨立讀回檢查 DPI、圖層名/順序/混合/標記、座標、通道識別與長度、素材筆數/ID/尺寸及全域區段長度；輸出大小、RAW spool、瀏覽器配額使用量前後差分顯示（不是實際磁碟峰值）。換檔時清理上一個輸出。測試增加全域 bytes 完全相同及 audit 檢查。V11.5 CI及部署待驗證。尚不可宣稱 Photoshop 全面相容或10GB以上實測已通過；實檔視覺、可編輯性、低磁碟實測仍需本機驗收，向量/舊效果部分未換算警告保留。測試頁 https://athcaga1225.github.io/media-press/psd-lab-v115.html?v=11.5 。正式首頁未改。


### V11.5 核心驗收結案（2026-12-10）
CI 24/24 通過，GitHub Pages 部署成功（24ffa822e806a7ed47ef4c0edb9afbed42eb6cad）。使用者依原始6GB PSB、50%縮小、保留內嵌素材的操作指示，回報「好了 可以了」。依上下文接受本次核心輸出驗收，V11.5 設為後續開發基準，不再要求同一份文件反覆測試。未收到逐項編輯/視覺檢查、精確容量或耗時數據，不得宣稱所有進階效果完全相容；10GB以上及實際物理磁碟峰值仍是獨立待驗收項。智慧型物件深度縮小列P1選用功能。使用者另指出診斷CTA過多且名稱相似；P2正式介面只保留「開始縮小」主CTA，預檢自動執行，診斷工具移至開發者區，素材保留以文字說明。正式站尚未修改。


### P1 V12.0（2026-12-10）
使用者確認進入P1。V11.5 與正式站保持不變。獨立 public/psd-lab-v120.html commit 27f626a419d38f413b6907bb2db9dfa0fa5dc022：依每個原始通道壓縮密度與縮放後像素量估計低/中/高容量、固定全域資料量不隨比例縮小；範圍為啟發式，非統計信賴區間或保證，不能直接等同實體磁碟需求。配額檢查至少容納固定資料；每64MiB輸出抽樣瀏覽器quota usage，可能不反映未提交的 writable 暫存、其他分頁或實體峰值。新增只列 direct-UUID.psb 的手動暫存清單、個別確認刪除、保護本分頁目前輸出；跨分頁仍靠使用者確認，未實作鎖。深度縮小維持關閉、未進入此階段；後續需獨立測試。新增估算及清單測試，CI/部署尚待確認。網址 https://athcaga1225.github.io/media-press/psd-lab-v120.html?v=12.0 。


### P1 V12.1（2026-12-10）
V12.0 CI及部署失敗（c42e47669fce3c2de57e5cf1e04a9cb894faefc2），原因 estimatePSBSize/inspectLabStorage 誤置於另一函式的區域作用域，CI ReferenceError；67fa78fd4156b5117170a45968f3ae0fc1943218 已移至頂層，未聲稱修復後CI通過。獨立 V12.1 public/psd-lab-v121.html commit 3c468011497d33c8cd3987598229ffbded3899c6：Web Locks 對單一輸出持有獨占鎖（寫入至下載/清理），跨分頁刪除需取得同鎖，不支援時禁用跨分頁刪除；舊版不持鎖，故需先關閉舊測試頁並完成下載。取消/失敗釋放鎖，配額抽樣降至每256MiB以降低額外開銷，固定資料下限檢查改善。新增模擬跨分頁鎖測試。V12.1 CI及部署尚待確認；真實瀏覽器鎖/效能與容量預估準度未測。尚未啟用深度縮小。V11.5及正式站不變。網址 https://athcaga1225.github.io/media-press/psd-lab-v121.html?v=12.1 。


### P1 V12.2 功能候選（2026-12-10）
V12.1 CI 27/27 通過且部署成功（68e76d80e826bd53ea7db913768ed09af4570f9d）。V12.2 commit 7954dd98129b98b523f0e4638d6a6f2e623353bc：選用深度縮小預設關閉，使用者取消保留原始素材才啟用；維持 RLE 合成預覽，逐筆稽核素材 ID/種類/尺寸/大小，縮小後若無容量收益則保留，未定位 liFD 也計入保留，列出本層實際縮小素材。新輸出使用 direct-locked-UUID，跨分頁刪除禁止舊版無鎖輸出；舊版可回原頁清除。RLE 重用 row scratch，連續圖層標頭合併至4MiB回填，減少記憶體配置及seek；尚未測真實效能。容量估算沿用保留原素材的參考範圍，深度縮小可能更小。新增測試；CI/部署尚待確認。V12.2 https://athcaga1225.github.io/media-press/psd-lab-v122.html?v=12.2 。P1 功能開發已涵蓋計畫項目，真實 Photoshop 深度縮小、估算準確度、磁碟峰值及效能仍待驗收，不宣稱 P1 全面結案。V11.5及正式站不改。
