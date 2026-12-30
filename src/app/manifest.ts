import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Everworn',
    short_name: 'Everworn',
    description: 'Your wardrobe on one rail. Photograph what you own, plan outfits and pack for trips.',
    start_url: '/',
    display: 'standalone',
    background_color: '#e9edf3',
    theme_color: '#e9edf3',
    categories: ['lifestyle', 'productivity'],
    icons: [
      { src: '/icons/everworn-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/everworn-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/everworn-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Add a piece', url: '/add' },
      { name: 'Style me', url: '/style' },
    ],
  };
}
