'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { RowPlan, CapacityStatus } from '@/lib/rowCapacity';
import ToolIcon from '@/components/ui/ToolIcon';
import RackBank from './RackBank';

type Snapshot = { power: number; air: number; status: CapacityStatus };

export default function CapacityPreview({ example, values }: { example: RowPlan; values: Snapshot[] }) {
  const [racks, setRacks] = useState(example.racks);
  const count = racks.filter((r) => r.upgraded).length;
  const { power, air, status } = values[count];
  const layout = racks.map((r) => Number(r.upgraded)).join('');
  return (
    <section className="rack-stage capacity-preview" aria-label="Interactive cooling example">
      <div className="preview-row">
        <div>
          <span className="preview-eyebrow">Live example</span>
          <h2>Rack capacity</h2>
        </div>
        <Link href={`/capacity?layout=${layout}`} prefetch={false}>
          Open planner <ToolIcon name="diagonal" size={16} />
        </Link>
      </div>
      <RackBank
        compact
        racks={racks}
        onToggle={(i) => setRacks(racks.map((r, j) => (i === j ? { ...r, upgraded: !r.upgraded } : r)))}
      />
      <div className="preview-row preview-metrics" role="status">
        <span>
          {count} upgraded <i /> {power} kW
        </span>
        <strong data-verdict={status}>
          {air === 0 ? 'At air limit' : `${Math.abs(air)} kW air ${air < 0 ? 'deficit' : 'reserve'}`}
        </strong>
      </div>
      <p>Tap a rack to switch between 60 and 90 kW.</p>
    </section>
  );
}
