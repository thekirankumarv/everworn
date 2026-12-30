// Draws every icon from the mark in src/lib/logo.json. Run with: node scripts/icons.mjs
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const { main, small } = JSON.parse(await readFile('src/lib/logo.json', 'utf8'));
const INDIGO = '#2c3192';

/** `size` is the mark's height as a share of the tile, `radius` the tile's corner. */
const tile = (path, size, radius = 0, middle = 128) => {
  const scale = (size * 256) / 232;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><title>Everworn</title><rect width="256" height="256" rx="${radius}" fill="${INDIGO}"/><path fill="#fff" transform="translate(${(128 - 128 * scale).toFixed(2)} ${(middle - 124 * scale).toFixed(2)}) scale(${scale.toFixed(4)})" d="${path}"/></svg>`;
};

const png = (svg, size) =>
  sharp(Buffer.from(svg), { density: 600 }).resize(size).png({ compressionLevel: 9 }).toBuffer();

await mkdir('public/icons', { recursive: true });
// The small mark is already drawn on a 16-pixel grid, so it is used at its own size to stay sharp.
const favicon = tile(small, 232 / 256, 52, 124);
await writeFile('src/app/icon.svg', favicon);
await writeFile('src/app/apple-icon.png', await png(tile(main, 0.66), 180));
for (const size of [192, 512]) {
  await writeFile(`public/icons/everworn-${size}.png`, await png(tile(main, 0.7, 56), size));
}
await writeFile('public/icons/everworn-maskable-512.png', await png(tile(main, 0.56), 512));

// An .ico file is a short index followed by ordinary PNGs.
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((size) => png(favicon, size)));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
images.forEach((image, i) => {
  const at = 6 + 16 * i;
  head.writeUInt8(sizes[i], at);
  head.writeUInt8(sizes[i], at + 1);
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(image.length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += image.length;
});
await writeFile('src/app/favicon.ico', Buffer.concat([head, ...images]));
