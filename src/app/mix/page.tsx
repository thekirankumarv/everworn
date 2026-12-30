import type { Metadata } from 'next';
import Mix from '@/components/mix/Mix';

export const metadata: Metadata = { title: 'Mix and match' };

export default function Page() {
  return <Mix />;
}
