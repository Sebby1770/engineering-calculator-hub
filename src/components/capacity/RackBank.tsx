import type { CapacityStatus, RowRack } from '@/lib/rowCapacity';
import { useId } from 'react';
import './bank.css';

interface Props {
  racks: RowRack[];
  onToggle: (index: number) => void;
  statuses?: CapacityStatus[];
  compact?: boolean;
}

export default function RackBank({ racks, onToggle, statuses, compact }: Props) {
  const code = useId().replace(/[^a-zA-Z0-9]/g, '');
  const id = (part: string) => code + part;
  const paint = (part: string) => `url(#${id(part)})`;
  return (
    <div className={`rack-bank${compact ? ' compact' : ''}`} role="group" aria-label="Toggle rack upgrades">
      <svg width="0" height="0" aria-hidden="true" className="rack-defs">
        <defs>
          <linearGradient id={id('metal')} x1="0" x2="1" y1="0" y2="1">
            <stop stopColor="#bdcfe4" />
            <stop offset=".15" stopColor="#6c849d" />
            <stop offset=".65" stopColor="#243a55" />
            <stop offset="1" stopColor="#8093af" />
          </linearGradient>
          <linearGradient id={id('tray')} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="#506481" />
            <stop offset=".3" stopColor="#243751" />
            <stop offset="1" stopColor="#0d192b" />
          </linearGradient>
          <pattern id={id('mesh')} width="3.4" height="4" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r=".85" fill="#040d18" />
            <circle cx="2.7" cy="3" r=".85" fill="#040d18" />
          </pattern>
          <symbol id={id('cabinet')} viewBox="0 0 78 160">
            <path d="M7 18 18 9h52l-10 9Z" fill={paint('metal')} />
            <path d="m60 18 10-9v133l-10 9Z" fill="#223751" stroke="#48617b" strokeWidth=".7" />
            <path d="m63 23 5-5v119l-5 5Z" fill="#0e2136" />
            <path d="M8 150h6v5H8zm45 0h6v5h-6z" fill="#7991a8" />
            <rect
              x="6"
              y="18"
              width="54"
              height="133"
              rx="1.4"
              fill={paint('metal')}
              stroke="currentColor"
              strokeWidth="1.2"
            />
            <path fill="#06101c" d="M9 21h48v127H9z" />
            <rect x="12" y="24" width="42" height="7" fill="#16293d" />
            <path d="M14 27.5h21" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="50" cy="27.5" r="1.35" fill="#76fac4" />
            {Array.from({ length: 10 }, (_, i) => (
              <g key={i} transform={`translate(12 ${34 + 11 * i})`}>
                <rect width="42" height="9.7" rx=".75" fill={paint('tray')} />
                <rect x="2" y="1" width="28" height="7.7" fill={paint('mesh')} />
                <path
                  d="M2 9h26m5-6h5"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  opacity={i % 3 === 0 ? 0.95 : 0.6}
                />
                <circle cx="37.5" cy="6" r=".9" fill={i % 4 === 1 ? '#ffca65' : '#60ecc2'} />
              </g>
            ))}
            <path d="M7 20v129m52-129v129" stroke="currentColor" strokeWidth="1.5" />
            <path fill="currentColor" opacity=".09" d="M9 21h48v127H9z" />
          </symbol>
        </defs>
      </svg>
      {racks.map((r, i) => {
        const power = r.upgraded ? r.upgradeKw : r.baseKw;
        const label = Number.isFinite(power) ? String(Number(power.toPrecision(5))) : '—';
        const issue =
          statuses?.[i] === 'fail' ? 'over local limit' : statuses?.[i] === 'limit' ? 'at local limit' : '';
        const title = `${r.id} · ${label} kW${issue ? ' · ' + issue : ''}`;
        return (
          <button
            key={i}
            type="button"
            className="rack-bay"
            title={title}
            aria-label={`Upgrade ${r.id}, ${label} kW${issue ? ', ' + issue : ''}`}
            aria-pressed={r.upgraded}
            data-issue={issue || undefined}
            onClick={() => onToggle(i)}
          >
            <svg viewBox="0 0 78 160" aria-hidden="true">
              <use href={'#' + id('cabinet')} />
            </svg>
            <span>
              {issue ? '! ' : ''}
              {r.id}
            </span>
            {!compact && (
              <strong>
                {label}
                <small> kW</small>
              </strong>
            )}
          </button>
        );
      })}
    </div>
  );
}
