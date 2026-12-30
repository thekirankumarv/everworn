import type { Metadata } from 'next';
import YearStory from '@/components/year/YearStory';

export const metadata: Metadata = { title: 'Your year in clothes' };

export default function Page() {
  return <YearStory />;
}
