# 小一點 design system

## Mode and scene
Operate. Desktop upload-limit workflow in normal room light. The user rejected the initial interface as too templated; the current interface uses a single workbench with a file tray and a shared horizontal output dock.

## Composition
1320px maximum width. Typographic heading at left, brief usage context at right. Full-width tabbed workbench, open upload surface with file tray at right. Target size, preservation rules and primary processing action share a bottom dock. No nested cards or detached settings card. At 720px the tray and dock stack.

## Typography
Locally subset Noto Sans TC, 400 and 600. UI subsets are approximately 48/49 KB. Normal body text uses actual Regular glyphs; headings and selected controls use 600. ASCII target-size numerals use Arial for compact, stable numeric widths. A 48px desktop heading steps down to 36px mobile. Task controls 13–14px, secondary details 11–12px.

## Palette
Ink #222a36, action #315fe9, muted #667181, canvas #f9fafc, tray #f7f9fd, output dock #edf2ff. Success #257043; warning #9a601c; errors #b3343e. Structural rules replace decorative shadows.

## Voice and terminology
Use direct, neutral Traditional Chinese. Name the action and next step; avoid slogans, metaphors, anthropomorphic requests and subjective promises. Use 選擇檔案 / 檔案清單 / 預覽結果 / 下載檔案 consistently. Errors explain what failed and how to recover. Keep file size limits and SVG exceptions explicit.

## States and accessibility
Empty, queued, engine loading, encoding, met/unmet target, failure, cancellation and individual downloads. Indeterminate progress only; no invented percentages. Focus rings, keyboard tab switching and reduced-motion support. Media names rendered as text. All results measured in bytes.
