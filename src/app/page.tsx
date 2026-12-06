import Link from 'next/link';
import Image from 'next/image';
import gearTrain from '@/assets/gear-train.webp';
import { calculators } from '@/data/calculators';
import { AdBanner } from '@/components/ads';
import ToolIcon from '@/components/ui/ToolIcon';
import CalculatorLibrary from '@/components/navigation/CalculatorLibrary';

export default function HomePage() {
  return (
    <div className="hub-home">
      <section className="hub-hero" aria-labelledby="home-title">
        <div className="hub-wrap hero-grid">
          <div>
            <p className="hero-stats"><span>{calculators.length} calculators</span><i aria-hidden="true" />{new Set(calculators.map(tool => tool.meta.category)).size} disciplines</p>
            <h1 id="home-title">Engineering<br />calculators<span>.</span></h1>
            <p className="hero-description">Find a formula, work through the numbers, and save your calculations to a project.</p>
            <div className="hero-actions">
              <a href="#calculators" className="hub-primary">Browse calculators <ToolIcon name="down" size={16} /></a>
              <Link href="/workspace" className="hub-secondary"><ToolIcon name="folder" size={17} /> My workspace</Link>
            </div>
          </div>
          <Link className="hero-feature" href="/gear-train-calculator" aria-label="Open the featured gear train calculator">
            <Image src={gearTrain} alt="" priority sizes="(min-width: 900px) 550px, (min-width: 701px) 45vw, 96vw" className="hero-photo" />
            <div className="hero-feature-caption">
              <div><span className="hero-feature-label">Featured calculator</span><strong>Gear train</strong></div>
              <span className="feature-arrow"><ToolIcon name="diagonal" size={20} /></span>
            </div>
          </Link>
        </div>
      </section>
      <AdBanner className="my-4" />
      <CalculatorLibrary />
    </div>
  );
}
