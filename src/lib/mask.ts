/** Clears specks: any opaque island smaller than `keep` times the largest one. Edits `alpha` in place. */
export function removeSpecks(alpha: Uint8ClampedArray, width: number, height: number, keep = 0.04) {
  const label = new Int32Array(width * height);
  const sizes = [0];
  const stack: number[] = [];
  for (let start = 0; start < alpha.length; start++) {
    if (label[start] || alpha[start] < 40) continue;
    const id = sizes.length;
    let size = 0;
    label[start] = id;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop()!;
      size++;
      const x = p % width;
      for (const q of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width])
        if (q >= 0 && q < alpha.length && !label[q] && alpha[q] >= 40) {
          label[q] = id;
          stack.push(q);
        }
    }
    sizes.push(size);
  }
  const floor = Math.max(...sizes) * keep;
  for (let i = 0; i < alpha.length; i++) if (alpha[i] && (!label[i] || sizes[label[i]] < floor)) alpha[i] = label[i] ? 0 : alpha[i] < 16 ? 0 : alpha[i];
}

/** Bounds of the visible area in RGBA pixels, or null when nothing is visible. */
export function bounds(rgba: Uint8ClampedArray, width: number, height: number) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (rgba[(y * width + x) * 4 + 3] > 60) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        bottom = y;
      }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/** Average of the most common colour family among opaque pixels. */
export function mainColour(rgba: Uint8ClampedArray) {
  const bins = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 200) continue;
    const key = ((rgba[i] >> 5) << 6) | ((rgba[i + 1] >> 5) << 3) | (rgba[i + 2] >> 5);
    const b = bins.get(key) ?? [0, 0, 0, 0];
    b[0]++; b[1] += rgba[i]; b[2] += rgba[i + 1]; b[3] += rgba[i + 2];
    bins.set(key, b);
  }
  const top = [...bins.values()].sort((a, b) => b[0] - a[0])[0];
  if (!top) return '#8b8d90';
  return `#${[1, 2, 3].map((k) => Math.round(top[k] / top[0]).toString(16).padStart(2, '0')).join('')}`;
}
