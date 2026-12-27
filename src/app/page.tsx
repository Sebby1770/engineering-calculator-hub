import Link from 'next/link';
import { exampleSource, prepareModel } from '@/lib/labModels';
import { prepareScan } from '@/lib/designLab';
import { evaluateRow, exampleRow } from '@/lib/rowCapacity';
import { withCount } from '@/lib/rowPlanning';
import { exampleFacility, evaluateFacility } from '@/lib/facility';
import { missions, evaluateMission } from '@/lib/batteryMission';
import { exampleBeam, evaluateBeam } from '@/lib/beamPlan';
import { exampleSensor, evaluateSensor } from '@/lib/sensorPlan';
import CapacityPreview, { type Demos } from '@/components/capacity/CapacityPreview';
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
  const { model, x, y, xs, ys } = prepareScan(prepareModel(exampleSource('battery')));
  const beam = exampleBeam();
  const demos: Demos = {
    // The seven elastic curves have the same shape at every section depth.
    // Store a single normalised shape per position and solve each depth separately.
    beam: Array.from({ length: 7 }, (_, i) => {
      const at = (i + 1) / 2;
      const plan = { ...beam, points: [{ ...beam.points[0], atM: at }] };
      const result = evaluateBeam(plan);
      if (result.status === 'invalid') throw new Error(result.error);
      return {
        at,
        left: result.leftKn,
        right: result.rightKn,
        limit: result.limitMm,
        shape: Array.from(
          { length: 41 },
          (_, j) => +(result.at(j / 10).deflectionMm / result.peakDeflection.value).toFixed(5),
        ),
        sections: [100, 120, 140, 160, 180].map((depth) => {
          const r = evaluateBeam({ ...plan, depthMm: depth });
          if (r.status === 'invalid') throw new Error(r.error);
          return {
            depth,
            stress: r.stressMpa,
            deflection: Math.abs(r.peakDeflection.value),
            status: r.status,
          };
        }),
      };
    }),
    map: {
      xs,
      ys,
      origin: ys.indexOf(y.value) * xs.length + xs.indexOf(x.value),
      cells: ys.flatMap((b) =>
        xs.map((a) => {
          const result = model.run(x.key, a, y.key, b);
          const voltage = result.checks.find((c) => c.label === model.focus)?.margin;
          if (voltage === undefined) throw new Error('Check the rover example inputs.');
          return { status: result.status, voltage };
        }),
      ),
    },
    facility: [false, true].map((contingency) => {
      const plan = { ...exampleFacility(), contingency };
      const result = evaluateFacility(plan);
      const feed = result.shared[0];
      return {
        status: result.status,
        total: result.totalKw,
        modules: feed.online,
        rating: plan.power.capacity,
        margin: feed.margin,
      };
    }),
    battery: Array.from({ length: 6 }, (_, i) => {
      const plan = { ...missions[0], cycles: i + 1 };
      const result = evaluateMission(plan);
      if (result.status === 'invalid') throw new Error(result.error);
      const trace = [{ time: 0, wh: result.usableWh }];
      for (let cycle = 0; cycle < plan.cycles; cycle++) {
        result.stages.forEach((stage, index) => {
          const previous = trace[trace.length - 1];
          const time = previous.time + plan.stages[index].minutes;
          const wh = previous.wh - stage.packWh;
          if (previous.wh > 0 && wh < 0) trace.push({ time: result.enduranceMinutes, wh: 0 });
          trace.push({ time, wh });
        });
      }
      return {
        status: result.status,
        minutes: result.totalMinutes,
        margin: result.marginWh,
        available: result.usableWh,
        trace,
      };
    }),
    sensor: [3.3, 4.5, 5, 6].map((maxV) => {
      const plan = { ...exampleSensor(), maxV };
      const result = evaluateSensor(plan);
      if (result.status === 'invalid') throw new Error(result.error);
      return {
        status: result.status,
        maxV,
        output: result.highV,
        low: result.lowV,
        margin: result.railMarginV,
        reference: plan.referenceV,
      };
    }),
  };
  return (
    <div className="hub-home">
      <section className="hub-hero" aria-labelledby="home-title">
        <div className="hub-wrap hero-grid">
          <div>
            <p className="hero-stats">
              <span>{calculators.length} calculators</span>
              <i aria-hidden="true" />
              {new Set(calculators.map((tool) => tool.meta.category)).size} disciplines
            </p>
            <h1 id="home-title">
              Engineering
              <br />
              calculators<span>.</span>
            </h1>
            <p className="hero-description">
              Link calculations, explore design trade-offs and share a report others can replay.
            </p>
            <div className="hero-actions">
              <a href="#calculators" className="hub-primary">
                Browse calculators <ToolIcon name="down" size={16} />
              </a>
              <Link href="/lab" className="hub-secondary">
                Open design lab <ToolIcon name="diagonal" size={17} />
              </Link>
            </div>
            <div className="hero-shortcuts">
              <Link className="hero-report" href="/battery-runtime-calculator?study=1" prefetch={false}>
                <ToolIcon name="grid" size={16} /> Try a range study
              </Link>
              <Link className="hero-report" href="/report" prefetch={false}>
                <ToolIcon name="folder" size={17} /> Review a project <ToolIcon name="arrow" size={16} />
              </Link>
            </div>
          </div>
          <CapacityPreview example={example} values={values} demos={demos} />
        </div>
      </section>
      <nav className="home-planners" aria-label="Design planners">
        <div className="hub-wrap">
          <PlannerLinks />
        </div>
      </nav>
      <AdBanner className="my-4" />
      <CalculatorLibrary />
    </div>
  );
}
