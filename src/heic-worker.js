import libheif from 'libheif-js/libheif-wasm/libheif-bundle.mjs';
let ready;
async function decode({ buffer, pixelLimit }) {
  ready ||= Promise.resolve(libheif());
  const lib = await ready;
  const images = new lib.HeifDecoder().decode(new Uint8Array(buffer));
  if (!images?.length) throw new Error('decode');
  const image = images.find(item => item.is_primary?.()) || images[0];
  try {
    const width = image.get_width(), height = image.get_height();
    if (width * height > pixelLimit) throw new Error('pixels');
    const target = { data: new Uint8ClampedArray(width * height * 4), width, height };
    await new Promise((resolve, reject) => image.display(target, result => result ? resolve() : reject(new Error('decode'))));
    return { width, height, pixels: target.data };
  } finally { for (const item of images) item.free?.(); }
}
self.onmessage = async ({ data }) => {
  try { const result = await decode(data); self.postMessage(result, [result.pixels.buffer]); }
  catch (error) { self.postMessage({ error: error?.message === 'pixels' ? 'pixels' : 'decode' }); }
};
