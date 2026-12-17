import Link from 'next/link';
import { evaluateRow, exampleRow } from '@/lib/rowCapacity';
import { withCount } from '@/lib/rowPlanning';
import CapacityPreview from '@/components/capacity/CapacityPreview';
import { calculators } from '@/data/calculators';
import { AdBanner } from '@/components/ads';
import ToolIcon from '@/components/ui/ToolIcon';
import { PlannerLinks } from '@/components/navigation/Planners';
import CalculatorLibrary from '@/components/navigation/CalculatorLibrary';

export default function HomePage() {
  // Precompute the identical-rack demo without shipping the full design engine to the library.
  const example = exampleRow();
  const values = Array.from({ length: example.racks.length + 1 }, (_, count) => {
    const result = evaluateRow(withCount(example, count));
    return { power: result.totalKw, air: result.air.margin, status: result.status };
  });
  return (
    <div className="hub-home">
      <section className="hub-hero" aria-labelledby="home-title">
        <div className="hub-wrap hero-grid">
          <div>
            <p className="hero-stats"><span>{calculators.length} calculators</span><i aria-hidden="true" />{new Set(calculators.map(tool => tool.meta.category)).size} disciplines</p>
            <h1 id="home-title">Engineering<br />calculators<span>.</span></h1>
            <p className="hero-description">Check a formula, compare designs and share the calculations behind a decision.</p>
            <div className="hero-actions">
              <a href="#calculators" className="hub-primary">Browse calculators <ToolIcon name="down" size={16} /></a>
              <Link href="/workbench" className="hub-secondary">Open workbench <ToolIcon name="diagonal" size={17} /></Link>
            </div>
          </div>
          <CapacityPreview example={example} values={values} />
        </div>
      </section>
      <nav className="home-planners" aria-label="Design planners">
        <div className="hub-wrap"><PlannerLinks /></div>
      </nav>
      <AdBanner className="my-4" />
      <CalculatorLibrary />
    </div>
  );
}
