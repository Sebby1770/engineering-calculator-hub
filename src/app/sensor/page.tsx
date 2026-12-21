import type { Metadata } from 'next';
import { absoluteUrl } from '@/lib/site';
import Sensor from './Sensor';
import './sensor.css';

export const metadata: Metadata = {
  title: 'Sensor signal-chain planner',
  description:
    'Size a loaded divider and RC filter for an ADC. Explore signal range, settling time, bandwidth and ideal resolution with component tolerances.',
  alternates: { canonical: absoluteUrl('/sensor') },
};

export default function SensorPage() {
  return <Sensor />;
}
