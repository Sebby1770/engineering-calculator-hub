import Link from 'next/link';
import { AdFooter } from '@/components/ads';
import SupportCheckoutButton from '@/components/billing/SupportCheckoutButton';
import Brand from './Brand';

export default function Footer() {
  return (
    <footer className="hub-footer">
      <AdFooter className="mb-8" />
      <div className="hub-wrap">
        <div className="footer-main">
          <Brand />
          <nav aria-label="Footer navigation">
            <Link href="/#calculators">Library</Link>
            <Link href="/workspace">Workspace</Link>
            <Link href="/pricing">Pricing</Link>
            <Link href="/about">About</Link>
            <Link href="/feedback">Request a calculator</Link>
          </nav>
          <SupportCheckoutButton compact />
        </div>
        <div className="footer-fineprint">
          <span>© {new Date().getFullYear()} Engineering Calculator Hub</span>
          <div><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><a href="https://github.com/Sebby1770/engineering-calculator-hub">GitHub ↗</a></div>
        </div>
      </div>
    </footer>
  );
}
