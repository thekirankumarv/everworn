import type { Metadata } from 'next';
import Add from '@/components/add/Add';

export const metadata: Metadata = { title: 'Add a piece' };

export default function AddPage() {
  return <Add />;
}
