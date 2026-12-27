import type { Metadata } from 'next';
import { absoluteUrl } from '@/lib/site';
import Beam from './Beam';
import './beam.css';

export const metadata: Metadata = {
  title: 'Beam planner',
  description:
    'Move point loads, combine partial distributed loads and inspect shear, bending moment and deflection along a simply supported or cantilever beam.',
  alternates: { canonical: absoluteUrl('/beam') },
};

export default function BeamPage() {
  return <Beam />;
}
