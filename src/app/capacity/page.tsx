import type { Metadata } from 'next';
import { absoluteUrl } from '@/lib/site';
import Planner from './Planner';
import './capacity.css';

export const metadata: Metadata = {
  title: 'Rack capacity planner',
  description:
    'Compare server rack upgrades against individual and shared water flow and air cooling limits. Inspect the calculation and export a replayable layout.',
  alternates: { canonical: absoluteUrl('/capacity') },
};
export default function CapacityPage() {
  return <Planner />;
}
