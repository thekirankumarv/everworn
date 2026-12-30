import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { relative } from 'node:path';

const walk = async (dir) =>
  (await readdir(dir, { withFileTypes: true, recursive: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, `${entry.parentPath}/${entry.name}`));

const PAGES = [
  '/',
  '/piece',
  '/add',
  '/style',
  '/mix',
  '/looks',
  '/calendar',
  '/trips',
  '/insights',
  '/year',
  '/privacy',
  '/settings',
];

/** Changes whenever a sample picture does, so browsers never keep showing an old one. */
export async function samplesVersion() {
  const hash = createHash('sha256');
  for (const name of (await walk('public/samples')).sort()) {
    hash.update(name).update(await readFile(`public/samples/${name}`));
  }
  return hash.digest('hex').slice(0, 10);
}

/** Writes the offline worker. Runs inside the build, before hosts copy the public folder. */
export async function writeServiceWorker(dist) {
  const assets = (await walk(`${dist}/static`))
    .filter((path) => /^(immutable\/)?(chunks|media)\//.test(path) && !/\.(map|wasm)$/.test(path))
    .map((path) => `/_next/static/${path}`);
  if (!assets.some((path) => path.endsWith('.js'))) {
    throw new Error('No scripts found for the offline worker. Has the build layout changed?');
  }
  const version = await samplesVersion();
  const samples = (await walk('public/samples')).map((path) => `/samples/${path}?v=${version}`);
  const files = [
    ...PAGES,
    ...assets,
    ...samples,
    '/icons/everworn-192.png',
    '/cutout.worker.js',
    '/manifest.webmanifest',
  ].sort();
  // Every build gets its own cache, because a page can change while its scripts stay the same.
  const id = createHash('sha256').update(files.join()).update(String(Date.now())).digest('hex').slice(0, 12);
  const source = await readFile('scripts/sw.template.js', 'utf8');
  const worker = source.replace('__CACHE__', `everworn-${id}`).replace('__FILES__', JSON.stringify(files));
  await writeFile('public/sw.js', worker);
  console.log(`Offline cache ${id}: ${files.length} files`);
}
