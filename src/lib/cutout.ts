type Reply = { type: 'progress'; value: number } | { type: 'ready' } | { type: 'mask'; id: number; mask: ImageBitmap } | { type: 'error'; id: number; reason: 'download' | 'run' };

export const MAX_SIDE = 1600;

export class PhotoError extends Error {}

let worker: Worker | undefined;
let next = 0;
const waiting = new Map<number, { resolve: (m: ImageBitmap) => void; reject: (e: Error) => void }>();
const watchers = new Set<(p: number) => void>();

function start() {
  if (worker) return worker;
  worker = new Worker('/cutout.worker.js', { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    if (data.type === 'progress') return watchers.forEach((w) => w(data.value));
    if (data.type === 'ready') return watchers.forEach((w) => w(1));
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.type === 'mask') job?.resolve(data.mask);
    else job?.reject(new PhotoError(data.reason === 'download' ? 'The cut-out tool didn’t finish downloading. Check your connection and try again.' : 'This device couldn’t cut the photo out. Try a smaller photo or another browser.'));
  };
  worker.onerror = () => {
    waiting.forEach((j) => j.reject(new PhotoError('The cut-out tool stopped. Reload the page and try again.')));
    waiting.clear();
    worker?.terminate();
    worker = undefined;
  };
  return worker;
}

/** Reads a photo the right way up, no larger than the working size. */
export async function readPhoto(file: Blob): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new PhotoError('This browser can’t open that photo. Save it as JPG or PNG and try again.');
  }
  const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * k));
  canvas.height = Math.max(1, Math.round(bitmap.height * k));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

export async function findMask(photo: HTMLCanvasElement, onDownload?: (p: number) => void) {
  const image = await createImageBitmap(photo);
  if (onDownload) watchers.add(onDownload);
  try {
    return await new Promise<ImageBitmap>((resolve, reject) => {
      const id = next++;
      waiting.set(id, { resolve, reject });
      start().postMessage({ id, image }, [image]);
    });
  } finally {
    if (onDownload) watchers.delete(onDownload);
  }
}

export const toBlob = (c: HTMLCanvasElement, type = 'image/webp', quality = 0.9) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new PhotoError('The picture couldn’t be saved.'))), type, quality));

/** A cut-out as a small JPEG on white, the one format every AI company reads. */
export async function onWhite(cutout: Blob, longest = 1024) {
  const picture = await createImageBitmap(cutout);
  const scale = Math.min(1, longest / Math.max(picture.width, picture.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) });
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(picture, 0, 0, c.width, c.height);
  picture.close();
  return toBlob(c, 'image/jpeg', 0.88);
}
