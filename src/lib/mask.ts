const VISIBLE = 40;
const FAINT = 16;

/** Clears specks: any opaque island smaller than `keep` times the largest one. Edits `alpha` in place. */
export function removeSpecks(alpha: Uint8ClampedArray, width: number, height: number, keep = 0.04) {
  const labels = new Int32Array(width * height);
  const sizes = [0];
  const stack: number[] = [];
  for (let start = 0; start < alpha.length; start++) {
    if (labels[start] || alpha[start] < VISIBLE) continue;
    const label = sizes.length;
    let size = 0;
    labels[start] = label;
    stack.push(start);
    while (stack.length) {
      const pixel = stack.pop()!;
      size++;
      const x = pixel % width;
      const left = x > 0 ? pixel - 1 : -1;
      const right = x < width - 1 ? pixel + 1 : -1;
      for (const next of [left, right, pixel - width, pixel + width]) {
        if (next < 0 || next >= alpha.length || labels[next] || alpha[next] < VISIBLE) continue;
        labels[next] = label;
        stack.push(next);
      }
    }
    sizes.push(size);
  }

  const smallest = Math.max(...sizes) * keep;
  for (let i = 0; i < alpha.length; i++) {
    const isSpeck = labels[i] ? sizes[labels[i]] < smallest : alpha[i] < FAINT;
    if (isSpeck) alpha[i] = 0;
  }
}

export function bounds(rgba: Uint8ClampedArray, width: number, height: number) {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] <= 60) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

export function mainColour(rgba: Uint8ClampedArray) {
  const families = new Map<number, { count: number; sums: [number, number, number] }>();
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 200) continue;
    const red = rgba[i];
    const green = rgba[i + 1];
    const blue = rgba[i + 2];
    const key = ((red >> 5) << 6) | ((green >> 5) << 3) | (blue >> 5);
    const family = families.get(key) ?? { count: 0, sums: [0, 0, 0] };
    family.count++;
    family.sums[0] += red;
    family.sums[1] += green;
    family.sums[2] += blue;
    families.set(key, family);
  }
  const [largest] = [...families.values()].sort((a, b) => b.count - a.count);
  if (!largest) return '#8b8d90';
  const channels = largest.sums.map((sum) =>
    Math.round(sum / largest.count)
      .toString(16)
      .padStart(2, '0'),
  );
  return `#${channels.join('')}`;
}
