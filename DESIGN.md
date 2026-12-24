# 小一點 design system

## Mode and scene
Operate. Desktop upload-limit workflow in normal room light. The user rejected the initial interface as too templated; the user supplied a workbench reference, then requested a compact upload surface with the file queue underneath on the left and processing settings on the right. Follow this composition.

## Composition
Desktop uses 1120px maximum width and a compact single-line heading. Full-width tabs above one rounded workbench. A shared centered dashed upload area (150px high on desktop) and a wide file queue occupy the flexible left column. The header privacy statement remains visible on desktop; mobile keeps the local privacy note. The right sidebar is 320px on desktop, 290px on intermediate screens, and stacks below the uploader at 720px. The left column follows upload, privacy, file list, ZIP download and status. The right column follows compression method, target or quality controls, preservation rule, then full-width start button. Both columns follow the same DOM and visual order on mobile. The main title has 1px letter spacing. All three processing modes reserve the same 360px settings area before their primary action; summaries sit at its bottom.

## Typography
Locally subset Noto Sans TC, 400 and 600. UI subsets are approximately 48/49 KB. Normal body text uses actual Regular glyphs; headings and selected controls use 600. All settings values share the inherited UI font. A 48px desktop heading steps down to 36px mobile. Editable field values and selects use 16px with 54px controls in all modes; field labels use 14px, secondary details 11–12px.

## Palette
Ink #222a36, action #315fe9, muted #667181, canvas #f9fafc, tray #f7f9fd, output dock #ffffff. Success #257043; warning #9a601c; errors #b3343e. Structural rules replace decorative shadows.

## Voice and terminology
Use direct, neutral Traditional Chinese. Name the action and next step; avoid slogans, metaphors, anthropomorphic requests and subjective promises. Use 選擇檔案 / 檔案清單 / 預覽結果 / 下載檔案 consistently. Errors explain what failed and how to recover. Keep file size limits and SVG exceptions explicit.

## States and accessibility
Empty, queued, engine loading, encoding, met/unmet target, failure, cancellation and individual downloads. Indeterminate progress only; no invented percentages. Focus rings, keyboard tab switching and reduced-motion support. Media names rendered as text. All results measured in bytes.

## Compression sidebar
Use ordinary bounded numeric fields and a separate unit selector. Presets sit below the target. In compression mode a two-option radio group selects a byte cap or image compression without a cap; preserve image files when switching. Quality levels apply to JPG / WebP; PNG / GIF use lossless optimization. Existing videos block unbounded mode with a clear inline recovery hint.

The preservation statement uses an informational check icon; it is fixed, not an editable checkbox. The primary button names the missing action when empty and changes to compression / conversion when files exist. Processing details stay collapsed in the sidebar. There is no FAQ section or header help link. The queue scrolls within a bounded height; desktop rows place thumbnail, file information and actions side by side. Mobile rows put actions below file information. Preserve established typography and blue action color.

Switching compression methods must not change the panel or page height: both field groups share one grid cell and the inactive group reserves intrinsic space while remaining invisible and disabled. Inputs align at 54px. Preserve values on switches; do not reserve this space in video conversion or SVG mode.

Batch download appears below the scrollable queue once results exist, with the available count and a compact live status. Keep it outside the scrolling list and preserve individual downloads. Packaging disables mutations, reports real file counts, and supports cancellation.

## Fixed desktop frame
At widths above 720px the entire page occupies exactly 100dvh: header and footer are fixed-size flex items, main and workspace use flex: 1 with min-height: 0. The workbench takes the remaining viewport height, unchanged across file count, modes, processing, preview and ZIP states. There is no desktop document scrolling or independent minimum workbench height. Short windows use compact header/title spacing. Grid rows use minmax(0, 1fr). The file list absorbs available space and scrolls internally; ZIP and status remain outside it, with bounded status text. The right sidebar scrolls independently when explanations expand. The SVG source uses a compact upload row and a separate, fully visible URL form; never give the source its own clipped scroll area. Mobile retains natural document flow. Waiting rows omit a redundant waiting status to keep the list compact.

The page uses a minimum viewport-height column: the footer sits at the viewport bottom when content is short and follows content when long. It never overlays the workbench.

All primary settings labels (including compression legend, video output and SVG labels) are 14px/600 with 1.5 line-height and 10px bottom spacing. Editable fields share 54px height, 10px radius and the same border color. Settings fields retain their normal borders on pointer focus. Only keyboard navigation via Tab or arrow keys shows one 2px ring; modifier shortcuts such as Command clear the navigation state. Tab navigation shows one 2px ring on the field group or standalone select; never stack a group ring and a unit-select ring.

The entire upload surface opens the file picker on pointer click, excluding embedded interactive controls (especially the SVG URL form). The existing choose button remains the keyboard entry point. Disable whole-surface picking while processing or packaging. The page heading has 64px bottom spacing above the workbench, 48px in short desktop windows, and 56px on mobile. Desktop upload content is vertically stacked and centered with 12px gaps inside a 150px frame. Mobile retains the vertical upload layout and 20px gaps. Apply spacing changes to the short-window override as well.

At short desktop heights, the left work area may scroll internally so upload, ZIP download and messages remain reachable; the file list retains a usable minimum scroll area. Never hide inaccessible controls just to suppress the document scrollbar.

PSD / PSB is a fourth independent tab and is available. It shares the upload frame, queue and fixed-height settings track, with its own size unit, DPI presets and determinate progress. Always keep the reminder to verify the result in Photoshop.

## Updates of 2026-12-23 (these override older statements above)
- Actual palette: ink #292830, action #505dd9, muted #6c6a74, canvas #f7f6f2, line #e3e0da, tint #eceefc.
- The settings track is 280px in every mode; it replaced the earlier 360px track. Main fields use the shared --field-height.
- Compression mode ends with an inline output-format row (36px select) in the slot of the preservation statement. That statement now lives in the processing help for compression and stays visible in video conversion.
- "完成後自動下載" sits on the right of the 處理說明 row. It is off by default and remembered.
- At 720px and below, once files are queued, the primary action is fixed to the bottom edge with a one-line settings summary, and row actions are 44px. Desktop is unaffected.
- The primary button reads 處理中 n / total for batches and 重新處理 when every file is already done with the current settings.
- PSD / PSB: percentage mode offers 75% / 50% / 25% presets below the input. A finished file uses one line: status pill, source → result size, change, dimensions, DPI and time (user request: no multi-row details). The Photoshop reminder appears once below the primary action instead of in every card.
