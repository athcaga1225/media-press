export const VIDEO_LIMIT = 500_000_000;
export const IMAGE_LIMIT = 100_000_000;
export const SVG_FILE_LIMIT = 5_000_000;
export const LARGE_VIDEO = 100_000_000;
export const isVideoFile = name => /\.(mp4|mov)$/i.test(name);
export function inputLimit(name, mode) {
  return mode === 'svg' ? SVG_FILE_LIMIT : isVideoFile(name) ? VIDEO_LIMIT : IMAGE_LIMIT;
}
export function inputError(file, mode) {
  if (!file.size) return '檔案為空白，請重新選擇。';
  const limit = inputLimit(file.name, mode);
  if (file.size > limit) {
    const size = file.size - limit < 10_000 ? `${file.size.toLocaleString('en-US')} bytes` : `${(file.size / 1_000_000).toFixed(2)} MB`;
    return `檔案大小為 ${size}，超過單檔 ${limit / 1_000_000} MB 上限。請選擇較小的檔案。`;
  }
  return '';
}
