import type { StoredItem } from '@/lib/db';
import type { Year } from '@/lib/year';

const W = 1080;
const H = 1350;

const load = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('A picture is missing.'));
    i.src = src;
  });

export async function yearCard(y: Year<StoredItem>, images: Map<string, string>): Promise<Blob> {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const c = canvas.getContext('2d')!;
  const family = getComputedStyle(document.body).getPropertyValue('--font-display') || 'system-ui';
  const font = (size: number, weight = 640) => {
    c.font = `${weight} ${size}px ${family}, system-ui, sans-serif`;
  };
  if ('fontStretch' in c) c.fontStretch = 'condensed';
  await document.fonts.ready;

  c.fillStyle = '#2c3192';
  c.fillRect(0, 0, W, H);
  c.textAlign = 'center';
  c.fillStyle = 'rgb(255 255 255 / 0.14)';
  font(470);
  c.fillText(y.year, W / 2, 440, W - 60);

  const top = y.top.slice(0, 3);
  const pics = await Promise.all(top.map((t) => load(images.get(t.item.id)!)));
  const spots = [
    [W / 2, 440, 620, 0],
    [250, 520, 440, -0.12],
    [W - 250, 520, 440, 0.12],
  ] as const;
  [2, 1, 0].forEach((n) => {
    const p = pics[n];
    if (!p) return;
    const [x, cy, box, turn] = spots[n];
    const k = Math.min((box * 0.85) / p.naturalWidth, box / p.naturalHeight);
    c.save();
    c.translate(x, cy);
    c.rotate(turn);
    c.shadowColor = 'rgb(0 0 0 / 0.35)';
    c.shadowBlur = 40;
    c.shadowOffsetY = 24;
    c.drawImage(p, (-p.naturalWidth * k) / 2, (-p.naturalHeight * k) / 2, p.naturalWidth * k, p.naturalHeight * k);
    c.restore();
  });

  c.fillStyle = '#f8fafc';
  font(92);
  c.fillText('My year in clothes', W / 2, 905, W - 120);
  const facts: [string, string][] = [
    [String(y.days), 'days dressed'],
    [String(y.wears), 'wears'],
    [`${y.used} of ${y.owned}`, 'pieces worn'],
  ];
  facts.forEach(([value, label], n) => {
    const x = 210 + n * 330;
    c.fillStyle = '#e8a91c';
    font(84);
    c.fillText(value, x, 1045, 300);
    c.fillStyle = '#f8fafc';
    font(34, 440);
    c.fillText(label, x, 1095, 300);
  });
  font(38, 480);
  c.fillText(`Most worn: ${y.top[0].item.name}`, W / 2, 1200, W - 120);
  if (y.colour) c.fillText(`Colour of the year: ${y.colour.name}`, W / 2, 1255, W - 120);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No picture'))), 'image/png'),
  );
}
