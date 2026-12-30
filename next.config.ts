import type { NextConfig } from 'next';
import { samplesVersion, writeServiceWorker } from './scripts/sw.mjs';

const nextConfig = async (): Promise<NextConfig> => ({
  env: { SAMPLES: await samplesVersion() },
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  compiler: { runAfterProductionCompile: ({ distDir }) => writeServiceWorker(distDir) },
  async headers() {
    return [
      { source: '/models/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
    ];
  },
});

export default nextConfig;
