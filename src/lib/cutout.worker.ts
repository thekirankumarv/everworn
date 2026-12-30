import * as ort from 'onnxruntime-web/webgpu';
import { removeSpecks } from './mask';

const SIZE = 1024;
const PIXELS = SIZE * SIZE;
const CACHE = 'everworn-model-1';
const PARTS = ['a', 'b', 'c', 'd'].map((p) => `/models/isnet16.${p}`);
const MODEL_BYTES = 90_661_254;

ort.env.wasm.wasmPaths = `${self.location.origin}/models/`;
ort.env.wasm.numThreads = 1;
ort.env.logLevel = 'error';

let session: Promise<ort.InferenceSession> | undefined;

async function download() {
  const cache = await caches.open(CACHE).catch(() => null);
  const received = PARTS.map(() => 0);
  const parts = await Promise.all(
    PARTS.map(async (url, index) => {
      const hit = await cache?.match(url);
      const res = hit ?? (await fetch(url));
      if (!res.ok || !res.body) throw new Error('download');
      const chunks: Uint8Array[] = [];
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received[index] += value.length;
        if (!hit) postMessage({ type: 'progress', value: received.reduce((a, b) => a + b) / MODEL_BYTES });
      }
      const blob = new Blob(chunks as BlobPart[]);
      if (!hit) await cache?.put(url, new Response(blob)).catch(() => {});
      return blob;
    }),
  );
  const model = new Uint8Array(await new Blob(parts).arrayBuffer());
  if (model.length !== MODEL_BYTES) {
    await caches.delete(CACHE);
    throw new Error('download');
  }
  return model;
}

async function load() {
  const model = await download();
  postMessage({ type: 'ready' });
  try {
    return await ort.InferenceSession.create(model, { executionProviders: ['webgpu'] });
  } catch {
    return ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  }
}

/** The photo squeezed into a square on white, as separate red, green and blue planes from -0.5 to 0.5. */
function readPixels(ctx: OffscreenCanvasRenderingContext2D, image: ImageBitmap) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.drawImage(image, 0, 0, SIZE, SIZE);
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
  const planes = new Float32Array(3 * PIXELS);
  for (let i = 0; i < PIXELS; i++) {
    for (let channel = 0; channel < 3; channel++) planes[channel * PIXELS + i] = data[i * 4 + channel] / 255 - 0.5;
  }
  return planes;
}

function toAlpha(output: Float32Array) {
  let low = Infinity;
  let high = -Infinity;
  for (const value of output) {
    if (value < low) low = value;
    if (value > high) high = value;
  }
  const alpha = new Uint8ClampedArray(PIXELS);
  for (let i = 0; i < PIXELS; i++) alpha[i] = (255 * (output[i] - low)) / (high - low || 1);
  return alpha;
}

self.onmessage = async ({ data }: MessageEvent<{ id: number; image: ImageBitmap }>) => {
  try {
    session ??= load();
    session.catch(() => (session = undefined));
    const model = await session;
    const canvas = new OffscreenCanvas(SIZE, SIZE);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const input = new ort.Tensor('float32', readPixels(ctx, data.image), [1, 3, SIZE, SIZE]);
    const results = await model.run({ [model.inputNames[0]]: input });
    const alpha = toAlpha(results[model.outputNames[0]].data as Float32Array);
    removeSpecks(alpha, SIZE, SIZE);

    const mask = ctx.createImageData(SIZE, SIZE);
    for (let i = 0; i < PIXELS; i++) mask.data[i * 4 + 3] = alpha[i];
    ctx.putImageData(mask, 0, 0);
    const bitmap = canvas.transferToImageBitmap();
    postMessage({ type: 'mask', id: data.id, mask: bitmap }, { transfer: [bitmap] });
  } catch (e) {
    const offline = e instanceof Error && /download|fetch/i.test(e.message);
    postMessage({ type: 'error', id: data.id, reason: offline ? 'download' : 'run' });
  }
};
