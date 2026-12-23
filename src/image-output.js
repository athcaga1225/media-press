/** Still images can change format; GIF and video always keep theirs. Animated WebP is resolved after reading the file. */
export function imageOutput(name, choice) {
  return ['jpg', 'png', 'webp'].includes(choice) && /\.(jpe?g|png|webp|heic|heif)$/i.test(name) ? choice : 'original';
}
