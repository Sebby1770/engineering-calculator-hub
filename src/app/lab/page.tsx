import type { Metadata } from 'next';
import { absoluteUrl } from '@/lib/site';
import Lab from './Lab';
import './lab.css';
import './tradeoffs.css';

export const metadata: Metadata = {
  title: 'Design lab',
  description:
    'Test ranges of two inputs across a beam, battery mission, sensor circuit, rack or facility. Explore trade-offs, shortlist fits and export a reproducible study.',
  alternates: { canonical: absoluteUrl('/lab') },
};
export default function LabPage() {
  return <Lab />;
}
