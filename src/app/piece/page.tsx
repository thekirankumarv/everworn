import type { Metadata } from 'next';
import Piece from '@/components/piece/Piece';

export const metadata: Metadata = { title: 'Piece' };

export default function PiecePage() {
  return <Piece />;
}
