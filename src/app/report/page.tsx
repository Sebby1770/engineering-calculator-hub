import type { Metadata } from 'next';
import { absoluteUrl } from '@/lib/site';
import Report from './Report';
import './report.css';
import './decision.css';

export const metadata: Metadata = {
  title: 'Engineering project report',
  description:
    'Recheck a design project, compare saved plans with alternatives and export a report of the limiting factors.',
  alternates: { canonical: absoluteUrl('/report') },
};
export default function ReportPage() {
  return <Report />;
}
