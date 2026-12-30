import { copyFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';

await mkdir('public/models', { recursive: true });
const RUNTIME = ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm'];
for (const file of RUNTIME) await copyFile(`node_modules/onnxruntime-web/dist/${file}`, `public/models/${file}`);

// Built outside the app bundle: Safari drops the URL fragment that Turbopack uses to configure workers.
await build({
  entryPoints: ['src/lib/cutout.worker.ts'],
  outfile: 'public/cutout.worker.js',
  bundle: true,
  minify: true,
  format: 'esm',
  target: ['chrome111', 'safari16.4', 'firefox115'],
  external: ['node:*', 'fs', 'path'],
  logLevel: 'warning',
});
