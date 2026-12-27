import type { Metadata } from 'next';
import { absoluteUrl } from '@/lib/site';
import Chains from './Chains';
import './chains.css';

export const metadata: Metadata = {
  title: 'Calculator chains',
  description:
    'Connect calculator results to another step, trace unit conversions and see how a change affects every dependent result.',
  alternates: { canonical: absoluteUrl('/chains') },
};

export default function ChainsPage() {
  return <Chains />;
}
