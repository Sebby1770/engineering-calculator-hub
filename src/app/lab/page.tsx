import type { Metadata } from 'next';
import { absoluteUrl } from '@/lib/site';
import Lab from './Lab';
import './lab.css';

export const metadata: Metadata = {
  title: 'Design lab',
  description:
    'Test ranges of two inputs across a battery mission, sensor circuit, rack or facility. Inspect margins, compare the nearest fit and export a reproducible study.',
  alternates: { canonical: absoluteUrl('/lab') },
};
export default function LabPage() {
  return <Lab />;
}
