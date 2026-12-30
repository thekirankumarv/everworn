import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { relative } from 'node:path';

const walk = async (dir) => (await readdir(dir, { withFileTypes: true, recursive: true })).filter((f) => f.isFile()).map((f) => relative(dir, `${f.parentPath}/${f.name}`));
const PAGES = ['/', '/piece', '/add', '/style', '/looks', '/calendar', '/trips', '/insights', '/privacy', '/settings'];

/** Changes whenever a sample picture does, so browsers never keep showing an old one. */
export async function samplesVersion() {
  const hash = createHash('sha256');
  for (const f of (await walk('public/samples')).sort()) hash.update(f).update(await readFile(`public/samples/${f}`));
  return hash.digest('hex').slice(0, 10);
}

/** Writes the offline worker. Runs inside the build, before hosts copy the public folder. */
export async function writeServiceWorker(dist) {
  const assets = (await walk(`${dist}/static`)).filter((f) => /^(immutable\/)?(chunks|media)\//.test(f) && !/\.(map|wasm)$/.test(f)).map((f) => `/_next/static/${f}`);
  if (!assets.some((f) => f.endsWith('.js'))) throw new Error('No scripts found for the offline worker. Has the build layout changed?');
  const version = await samplesVersion();
  const samples = (await walk('public/samples')).map((f) => `/samples/${f}?v=${version}`);
  const files = [...PAGES, ...assets, ...samples, '/icons/everworn-192.png', '/cutout.worker.js', '/manifest.webmanifest'].sort();
  // Every build gets its own cache, because a page can change while its scripts stay the same.
  const id = createHash('sha256').update(files.join()).update(String(Date.now())).digest('hex').slice(0, 12);
  const source = await readFile('scripts/sw.template.js', 'utf8');
  await writeFile('public/sw.js', source.replace('__CACHE__', `everworn-${id}`).replace('__FILES__', JSON.stringify(files)));
  console.log(`Offline cache ${id}: ${files.length} files`);
}
