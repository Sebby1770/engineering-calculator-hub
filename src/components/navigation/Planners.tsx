import Link from 'next/link';
import ToolIcon from '@/components/ui/ToolIcon';

export const planners = [
  { href: '/beam', title: 'Beam planner', detail: 'Size a section under load.' },
  { href: '/chains', title: 'Calculator chains', detail: 'Link outputs to inputs.' },
  { href: '/capacity', title: 'Rack capacity', detail: 'Balance rack cooling limits.' },
  { href: '/facility', title: 'Facility capacity', detail: 'Optimise a hall for an outage.' },
  { href: '/battery', title: 'Battery mission', detail: 'Trace losses from pack to load.' },
  { href: '/sensor', title: 'Sensor signal chain', detail: 'Check an ADC input circuit.' },
];

export function PlannerLinks({ current, close }: { current?: string; close?: () => void }) {
  return planners.map(({ href, title, detail }) => (
    <Link
      key={href}
      href={href}
      className="planner-link"
      prefetch={false}
      onClick={close}
      aria-current={current === href ? 'page' : undefined}
    >
      <svg
        className="planner-icon"
        aria-hidden="true"
        viewBox="0 0 48 48"
        width="48"
        height="48"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        {href === '/capacity' ? (
          <>
            {[9, 20, 31].map((y) => (
              <g key={y} transform={`translate(10, ${y})`}>
                <rect width="28" height="8" rx="2" />
                <path d="M4 4h10m7 0h2" />
              </g>
            ))}
          </>
        ) : href === '/facility' ? (
          <>
            <path d="M24 18v6M11 30v-6h26v6M24 24v6" />
            <rect x="17" y="8" width="14" height="10" rx="2" fill="currentColor" fillOpacity=".16" />
            {[6, 19, 32].map((x) => (
              <rect key={x} x={x} y="30" width="10" height="9" rx="1.5" />
            ))}
          </>
        ) : href === '/beam' ? (
          <>
            <path d="M5 25h38M9 25l-5 9h10zM39 25l-5 9h10zM24 6v14m-5-5 5 5 5-5" />
            <path d="M9 25q15 14 30 0" strokeDasharray="3 3" />
          </>
        ) : href === '/chains' ? (
          <>
            <rect x="5" y="6" width="15" height="13" rx="2" />
            <rect x="28" y="29" width="15" height="13" rx="2" />
            <path d="M20 12h12q4 0 4 4v8m-4-4 4 4 4-4M28 36H16q-4 0-4-4v-8m-4 4 4-4 4 4" />
          </>
        ) : href === '/sensor' ? (
          <>
            <rect x="6" y="9" width="36" height="30" rx="4" />
            <path d="M10 26h6l4-10 6 17 4-10h8"/>
            <path d="M14 14h2m16 20h2"/>
          </>
        ) : (
          <>
            <rect x="7" y="14" width="31" height="20" rx="3" />
            <path d="M41 21v6M25 18l-7 7h8l-6 6" strokeWidth="2" />
          </>
        )}
      </svg>
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      <ToolIcon name="diagonal" size={17} />
    </Link>
  ));
}
