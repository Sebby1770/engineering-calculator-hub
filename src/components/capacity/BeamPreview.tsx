import type { Demos } from './CapacityPreview';

export default function BeamPreview({
  beam,
  section,
  setPosition,
}: {
  beam: Demos['beam'][number];
  section: number;
  setPosition: (i: number) => void;
}) {
  const { at, left, right, shape, limit } = beam;
  const { deflection, status } = beam.sections[section];
  const x = 30 + 105 * at;
  const tone = status === 'pass' ? '#73f5d4' : '#ffac95';
  const curve = shape
    .map((scale, i) => `${30 + i * 10.5} ${(59 + scale * deflection * 4).toFixed(2)}`)
    .join(' L');
  return (
    <div className="demo-beam">
      <svg viewBox="0 0 480 152" aria-hidden="true" fill="none" strokeLinejoin="round" strokeLinecap="round">
        <defs>
          <linearGradient id="beam-fill" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor={tone} stopOpacity=".06" />
            <stop offset="1" stopColor={tone} stopOpacity=".27" />
          </linearGradient>
        </defs>
        <path d={'M' + curve + 'Z'} fill="url(#beam-fill)" />
        <g stroke="#8fbcdc" strokeWidth="1.5">
          <path d="M30 59l-13 20h26zM450 59l-13 20h26z" fill="#153952" />
          <path d="M14 82h32M434 86h32M20 82l-4 5m12-5-4 5m12-5-4 5m12-5-4 5" />
          {[442, 450, 458].map((cx) => (
            <circle key={cx} cx={cx} cy="82.5" r="2" />
          ))}
          <path
            d="M30 121v15m0-7h185m50 0h185m0-8v15m-420-7 7-3m-7 3 7 3m413-3-7-3m7 3-7 3"
            strokeOpacity=".72"
          />
        </g>
        <path d="M30 55H450V59H30Z" stroke="#accef4" fill="#bedefe" fillOpacity=".4" />
        {Array.from({ length: 7 }, (_, i) => (
          <path key={i} d={`M${30 + (i + 1) * 52.5} 48v5`} stroke="#91b6da" />
        ))}
        <path d={`M73 ${59 + limit * 4}h334`} stroke="#f6cd80" strokeDasharray="4 5" />
        <path d={'M' + curve} stroke={tone} strokeWidth="3" />
        <g transform={`translate(${x} 0)`}>
          <rect x="-52" y="7" width="104" height="25" rx="6" fill="#c7e5ff" />
          <text textAnchor="middle" y="24" fontSize="13" fontWeight="650" fill="#0b2948">
            10 kN · {at} m
          </text>
          <path d="M0 32v18m-6-6 6 7 6-7" stroke="#c7e5ff" strokeWidth="3" />
          <path d="M-59 15l-5 5 5 5m118 0 5-5-5-5" stroke="#9fc5ed" strokeWidth="1.6" />
        </g>
        <g fontSize="13" textAnchor="middle" fill="#c2d9f3">
          <text x="36" y="107">
            {left} kN
          </text>
          <text x="444" y="107">
            {right} kN
          </text>
          <text x="240" y="134">
            4 m
          </text>
          <text x="340" y="121" fontSize="12" fill="#ffdb96">
            L/360
          </text>
        </g>
      </svg>
      <input
        aria-label="Load position in metres"
        aria-valuetext={at + ' metres from the left support'}
        type="range"
        min="0.5"
        max="3.5"
        step="0.5"
        value={at}
        onChange={(e) => setPosition(e.target.valueAsNumber * 2 - 1)}
      />
    </div>
  );
}
