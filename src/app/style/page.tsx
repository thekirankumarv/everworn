import type { Metadata } from 'next';
import StyleMe from '@/components/style/StyleMe';

export const metadata: Metadata = { title: 'Style me' };

export default function Page() {
  return <StyleMe />;
}
