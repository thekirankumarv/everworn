import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Pictures come from the browser's own storage, which next/image can't optimise.
    rules: { '@next/next/no-img-element': 'off' },
  },
  {
    // Per-frame animation writes to three.js objects and refs by design.
    files: ['src/components/scene/**'],
    rules: { 'react-hooks/immutability': 'off' },
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts']),
]);
