import * as ort from 'onnxruntime-web/webgpu';
import { removeSpecks } from './mask';

const SIZE = 1024;
const PARTS = ['a', 'b', 'c', 'd'].map((p) => `/models/isnet16.${p}`);
const TOTAL = 90_661_254;

ort.env.wasm.wasmPaths = `${self.location.origin}/models/`;
ort.env.wasm.numThreads = 1;
ort.env.logLevel = 'error';

let session: Promise<ort.InferenceSession> | undefined;

async function download() {
  const cache = await caches.open('everworn-model-1').catch(() => null);
  const seen = PARTS.map(() => 0);
  const parts = await Promise.all(
    PARTS.map(async (url, n) => {
      const hit = await cache?.match(url);
      const res = hit ?? (await fetch(url));
      if (!res.ok || !res.body) throw new Error('download');
      const chunks: Uint8Array[] = [];
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        seen[n] += value.length;
        if (!hit) postMessage({ type: 'progress', value: seen.reduce((a, b) => a + b) / TOTAL });
      }
      const blob = new Blob(chunks as BlobPart[]);
      if (!hit) await cache?.put(url, new Response(blob)).catch(() => {});
      return blob;
    }),
  );
  const model = new Uint8Array(await new Blob(parts).arrayBuffer());
  if (model.length !== TOTAL) {
    await caches.delete('everworn-model-1');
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

self.onmessage = async ({ data }: MessageEvent<{ id: number; image: ImageBitmap }>) => {
  try {
    session ??= load();
    session.catch(() => (session = undefined));
    const s = await session;
    const canvas = new OffscreenCanvas(SIZE, SIZE);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.drawImage(data.image, 0, 0, SIZE, SIZE);
    const px = ctx.getImageData(0, 0, SIZE, SIZE).data;
    const n = SIZE * SIZE;
    const input = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) input[c * n + i] = px[i * 4 + c] / 255 - 0.5;
    const out = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) }))[s.outputNames[0]].data as Float32Array;
    let lo = Infinity, hi = -Infinity;
    for (const v of out) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const alpha = new Uint8ClampedArray(n);
    for (let i = 0; i < n; i++) alpha[i] = (255 * (out[i] - lo)) / (hi - lo || 1);
    removeSpecks(alpha, SIZE, SIZE);
    const mask = ctx.createImageData(SIZE, SIZE);
    for (let i = 0; i < n; i++) mask.data[i * 4 + 3] = alpha[i];
    ctx.putImageData(mask, 0, 0);
    const bitmap = canvas.transferToImageBitmap();
    postMessage({ type: 'mask', id: data.id, mask: bitmap }, { transfer: [bitmap] });
  } catch (e) {
    postMessage({ type: 'error', id: data.id, reason: e instanceof Error && /download|fetch/i.test(e.message) ? 'download' : 'run' });
  }
};
