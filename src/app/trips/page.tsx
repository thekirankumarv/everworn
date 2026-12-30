import type { Metadata } from 'next';
import Trips from '@/components/trips/Trips';

export const metadata: Metadata = { title: 'Trips' };

export default function Page() {
  return <Trips />;
}
