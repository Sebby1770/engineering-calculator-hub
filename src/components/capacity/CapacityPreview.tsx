'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { RowPlan, CapacityStatus } from '@/lib/rowCapacity';
import ToolIcon from '@/components/ui/ToolIcon';
import LabPreview, { type DemoMap } from './LabPreview';
import BeamPreview from './BeamPreview';
import RackBank from './RackBank';
import './scenarios.css';

type Snapshot = { power: number; air: number; status: CapacityStatus };
export type Demos = {
  beam: {
    at: number;
    left: number;
    right: number;
    limit: number;
    shape: number[];
    sections: { depth: number; stress: number; deflection: number; status: CapacityStatus }[];
  }[];
  map: DemoMap;
  facility: { status: CapacityStatus; total: number; modules: number; rating: number; margin: number }[];
  battery: {
    status: CapacityStatus;
    minutes: number;
    margin: number;
    available: number;
    trace: { time: number; wh: number }[];
  }[];
  sensor: {
    status: CapacityStatus;
    maxV: number;
    output: number;
    low: number;
    reference: number;
    margin: number;
  }[];
};
const choices = ['Beam', 'Lab', 'Racks', 'Facility', 'Battery', 'Sensor'];
function Controls({
  values,
  index,
  onChange,
  label,
}: {
  values: string[];
  index: number;
  onChange: (index: number) => void;
  label: string;
}) {
  return (
    <div className="demo-controls" role="group" aria-label={label}>
      {values.map((v, i) => (
        <button key={v} aria-pressed={i === index} onClick={() => onChange(i)}>
          {v}
        </button>
      ))}
    </div>
  );
}

function FacilityDiagram({ data }: { data: Demos['facility'][number] }) {
  return (
    <svg
      className="demo-drawing"
      viewBox="0 0 426 105"
      role="img"
      aria-label={data.modules + ' modules online feeding three compute rows'}
    >
      <g stroke="#6186a5" strokeWidth="1.4" fill="none">
        <path d="M55 51V70H370V51M213 51V85M95 70v15m236-15v15" />
      </g>
      {[55, 213, 370].map((x, i) => {
        const active = i < data.modules;
        const tone = active ? '#7cffe0' : '#ffb099';
        return (
          <g key={i} transform={`translate(${x},0)`}>
            <rect
              x="-54"
              y="4"
              width="108"
              height="49"
              rx="5"
              stroke={tone}
              fill={active ? '#123951' : '#412e39'}
            />
            <path d="M-43 15v26m5-26v26m5-26v26" stroke={tone} strokeOpacity=".6" strokeWidth="2" />
            <circle cx="42" cy="14" r="2.5" fill={tone} />
            <text fill={tone} textAnchor="middle" y="34" x="7" fontSize="15" fontWeight="600">
              {active ? data.rating + ' kW' : 'Offline'}
            </text>
            <path d="M0 54v16" stroke={tone} strokeWidth="2" strokeDasharray={active ? '' : '3 3'} />
          </g>
        );
      })}
      {[95, 213, 331].map((x) => (
        <g key={x}>
          <rect x={x - 45} y="84" height="18" width="90" rx="3" fill="#0b2035" stroke="#779abc" />
          {Array.from({ length: 8 }, (_, i) => (
            <rect
              key={i}
              x={x - 39 + i * 10}
              y="88"
              height="10"
              width="7"
              rx="1"
              fill={i < 3 ? '#6adcff' : '#557590'}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}

function BatteryDiagram({ data }: { data: Demos['battery'][number] }) {
  const pct = Math.max(0, data.margin / data.available);
  const line = data.trace
    .map(({ time, wh }) =>
      [156 + (time * 264) / data.minutes, 8 + 86 * Math.min(1, 1 - wh / data.available)].join(','),
    )
    .join(' ');
  return (
    <svg
      className="demo-drawing"
      viewBox="0 0 426 105"
      role="img"
      aria-label={'Estimated energy remaining ' + Math.round(100 * pct) + ' percent'}
    >
      <rect x="2" y="26" width="115" height="55" rx="8" fill="#04192d" stroke="#96bedf" strokeWidth="2" />
      <path d="M122 43h4v20h-4" stroke="#96bedf" strokeWidth="3" strokeLinejoin="round" />
      {Array.from({ length: 10 }, (_, i) => (
        <rect
          key={i}
          x={10 + 10 * i}
          y="34"
          width="8"
          height="39"
          rx="2"
          fill={i < Math.round(10 * pct) ? '#5befbf' : '#284863'}
        />
      ))}
      <text x="59" textAnchor="middle" y="17" fontSize="14" fill="#d1e6ff">
        {Math.round(pct * 100)}% left
      </text>
      <path
        d="M156 8h264m-264 43h264m-264 43h264M156 8v86m88-86v86m88-86v86m88-86v86"
        stroke="#90b6df"
        strokeOpacity=".35"
      />
      <polygon points={line + ' 420,94 156,94'} fill="#47e7bb" fillOpacity=".12" />
      <polyline points={line} fill="none" stroke={data.margin < 0 ? '#ffa693' : '#61eac2'} strokeWidth="3" />
      <circle cx="420" cy={94 - pct * 86} r="4" fill="white" />
    </svg>
  );
}

function SensorDiagram({ data }: { data: Demos['sensor'][number] }) {
  const y = (v: number) => 96 - v * 21;
  const mid = (data.output + data.low) / 2;
  const values = Array.from({ length: 161 }, (_, i) => [
    2 + (329 * i) / 160,
    y(mid + ((data.output - data.low) / 2) * Math.sin((i * Math.PI) / 40)),
  ]);
  const ceiling = y(data.reference);
  return (
    <svg
      className="demo-drawing"
      viewBox="0 0 426 105"
      role="img"
      aria-label={`Nominal signal peaks at ${data.output.toFixed(2)} volts with a ${data.reference} volt reference`}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <path key={i} d={`M${i * 41 + 2} 6v90`} stroke="#90b6df" strokeOpacity=".28" />
      ))}
      <path d="M2 96h330m-330-45h330" stroke="#90b6df" strokeOpacity=".28" />
      <path d={`M2 ${ceiling}H332`} stroke="#ffbd76" strokeWidth="1.7" strokeDasharray="4 4" />
      <text x="341" y={ceiling + 4} fontSize="14" fill="#ffcd94">
        {data.reference} V rail
      </text>
      <text x="341" y="98" fontSize="14" fill="#bbd2ed">
        0 V
      </text>
      <polyline
        points={values.map((p) => p.join(',')).join(' ')}
        stroke="#ffac9b"
        fill="none"
        strokeWidth="3"
      />
      <polyline
        points={values.map(([x, v]) => [x, Math.max(v, ceiling)].join(',')).join(' ')}
        stroke="#69efd9"
        fill="none"
        strokeWidth="3"
      />
    </svg>
  );
}

export default function CapacityPreview({
  example,
  values,
  demos,
}: {
  example: RowPlan;
  values: Snapshot[];
  demos: Demos;
}) {
  const [mode, setMode] = useState(0);
  const [racks, setRacks] = useState(example.racks);
  const [outage, setOutage] = useState(1);
  const [cycle, setCycle] = useState(3);
  const [input, setInput] = useState(1);
  const count = racks.filter((r) => r.upgraded).length;
  const { power, air, status } = values[count];
  const layout = racks.map((r) => Number(r.upgraded)).join('');
  const hall = demos.facility[outage];
  const pack = demos.battery[cycle];
  const sensor = demos.sensor[input];
  const [point, setPoint] = useState(demos.map.origin);
  const { xs, ys, cells } = demos.map;
  const sample = cells[point];
  const [position, setPosition] = useState(3);
  const [section, setSection] = useState(0);
  const beam = demos.beam[position];
  const selected = beam.sections[section];
  const options = [
    {
      title: 'Beam deflection',
      href: '/beam?at=' + beam.at + '&depth=' + selected.depth,
      status: selected.status,
      value: selected.deflection.toFixed(2) + ' mm · ' + selected.stress.toFixed(1) + ' MPa',
      outcome:
        Math.abs(selected.deflection - beam.limit).toFixed(2) +
        (selected.deflection > beam.limit ? ' mm over limit' : ' mm to spare'),
      hint: 'Drag the load or change depth. Deflection is exaggerated.',
    },
    {
      title: 'Rover power map',
      href: '/lab?example=battery&point=' + point,
      status: sample.status,
      value: xs[point % xs.length] + ' mΩ · ' + ys[Math.floor(point / xs.length)] + ' W',
      outcome:
        sample.status === 'pass'
          ? sample.voltage.toFixed(2) + ' V above minimum'
          : sample.voltage <= 0
            ? Math.abs(sample.voltage).toFixed(2) + ' V below minimum'
            : 'Other limit exceeded',
      hint: 'Tap a tile to check the cable and climb load together.',
    },
    {
      title: 'Rack capacity',
      href: `/capacity?layout=${layout}`,
      status,
      value: `${count} upgraded · ${power} kW`,
      outcome: air === 0 ? 'At air limit' : `${Math.abs(air)} kW air ${air < 0 ? 'deficit' : 'reserve'}`,
      hint: 'Select a rack to switch between 60 and 90 kW.',
    },
    {
      title: 'Facility capacity',
      href: '/facility?mode=' + (outage ? 'outage' : 'normal'),
      status: hall.status,
      value: `${hall.total} kW · 24 racks`,
      outcome: `${Math.abs(hall.margin)} kW ${hall.margin < 0 ? 'short' : 'left'}`,
      hint: 'Compare all three power modules with a single outage.',
    },
    {
      title: 'Battery mission',
      href: '/battery?cycles=' + (cycle + 1),
      status: pack.status,
      value: `${pack.minutes} min · 24 V`,
      outcome: `${Math.abs(pack.margin).toFixed(1)} Wh ${pack.margin < 0 ? 'short' : 'left'}`,
      hint: 'Change the number of 30-minute rover inspection rounds.',
    },
    {
      title: 'Sensor signal chain',
      href: '/sensor?maxV=' + sensor.maxV,
      status: sensor.status,
      value: `${sensor.output.toFixed(2)} V peak`,
      outcome: `${Math.abs(sensor.margin).toFixed(2)} V ${sensor.margin < 0 ? 'over rail' : 'rail margin'}`,
      hint: 'Set peak input. The trace is nominal. Margins include tolerances.',
    },
  ];
  const active = options[mode];
  return (
    <section className="rack-stage capacity-preview" aria-label="Interactive engineering examples">
      <div className="preview-row">
        <div>
          <span className="preview-eyebrow">Live example</span>
          <h2>{active.title}</h2>
        </div>
        <Link href={active.href} prefetch={false}>
          {mode === 1 ? 'Inspect in lab' : 'Open planner'} <ToolIcon name="diagonal" size={16} />
        </Link>
      </div>
      <div className="demo-tabs">
        <Controls values={choices} index={mode} label="Choose a live example" onChange={setMode} />
      </div>
      <div className="demo-graphic">
        {mode === 0 ? (
          <>
            <BeamPreview {...{ beam, section, setPosition }} />
            <div className="demo-depth">
              <span>Depth (mm)</span>
              <Controls
                values={beam.sections.map((s) => String(s.depth))}
                index={section}
                label="Section depth in mm"
                onChange={setSection}
              />
            </div>
          </>
        ) : mode === 1 ? (
          <LabPreview map={demos.map} point={point} select={setPoint} />
        ) : mode === 2 ? (
          <RackBank
            compact
            racks={racks}
            onToggle={(i) => setRacks(racks.map((r, j) => (i === j ? { ...r, upgraded: !r.upgraded } : r)))}
          />
        ) : mode === 3 ? (
          <>
            <FacilityDiagram data={hall} />
            <Controls
              values={['Normal', 'One offline']}
              label="Power modules"
              index={outage}
              onChange={setOutage}
            />
          </>
        ) : mode === 4 ? (
          <>
            <BatteryDiagram data={pack} />
            <Controls
              values={demos.battery.map((_, i) => String(i + 1))}
              label="Number of rounds"
              index={cycle}
              onChange={setCycle}
            />
          </>
        ) : (
          <>
            <SensorDiagram data={sensor} />
            <Controls
              values={demos.sensor.map((s) => s.maxV + ' V')}
              label="Peak sensor input"
              index={input}
              onChange={setInput}
            />
          </>
        )}
      </div>
      <div className="preview-row preview-metrics" role="status">
        <span>{active.value}</span>
        <strong data-verdict={active.status}>{active.outcome}</strong>
      </div>
      <p>{active.hint}</p>
    </section>
  );
}
