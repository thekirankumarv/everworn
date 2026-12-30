import type { Metadata, Viewport } from 'next';
import { Mozilla_Headline, Mozilla_Text } from 'next/font/google';
import Shell from '@/components/shell/Shell';
import './globals.css';

const display = Mozilla_Headline({ subsets: ['latin'], variable: '--font-display', axes: ['wdth'] });
const text = Mozilla_Text({ subsets: ['latin'], variable: '--font-text' });

export const metadata: Metadata = {
  title: { default: 'Everworn', template: '%s | Everworn' },
  description: 'Your wardrobe on one rail. Photograph what you own, plan outfits and pack for trips.',
  applicationName: 'Everworn',
  appleWebApp: { capable: true, title: 'Everworn', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  themeColor: '#e9edf3',
  viewportFit: 'cover',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`}>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
