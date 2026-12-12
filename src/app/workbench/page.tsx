import type { Metadata } from 'next';
import { absoluteUrl } from '@/lib/site';
import Workbench from './Workbench';
import './workbench.css';

export const metadata: Metadata = {
  title: 'Design review workbench',
  description:
    'Compare rack cooling limits or linked gear and shaft designs. Trace each assumption and replay a portable review.',
  alternates: { canonical: absoluteUrl('/workbench') },
};
export default function WorkbenchPage() {
  return <Workbench />;
}
