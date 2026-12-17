import type { Metadata } from 'next';
import { absoluteUrl } from '@/lib/site';
import Facility from './Facility';
import '../capacity/capacity.css';
import './facility.css';

export const metadata: Metadata = {
  title: 'Facility capacity planner',
  description:
    'Build a multi-row compute hall. Test power feeds, water branches, air zones and individual racks under normal and single-module outage conditions.',
  alternates: { canonical: absoluteUrl('/facility') },
};

export default function FacilityPage() {
  return <Facility />;
}
