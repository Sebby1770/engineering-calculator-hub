import type { Metadata } from 'next';
import { absoluteUrl } from '@/lib/site';
import MissionPlanner from './MissionPlanner';
import './battery.css';

export const metadata: Metadata = {
  title: 'Battery mission planner',
  description:
    'Turn a repeating load schedule into a battery capacity estimate. Compare pack energy, wire and converter losses, per-stage voltage drop, endurance and peak current limits.',
  alternates: { canonical: absoluteUrl('/battery') },
};
export default function BatteryPage() {
  return <MissionPlanner />;
}
