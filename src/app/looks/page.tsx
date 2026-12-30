import type { Metadata } from 'next';
import Looks from '@/components/looks/Looks';

export const metadata: Metadata = { title: 'Saved looks' };

export default function LooksPage() {
  return <Looks />;
}
