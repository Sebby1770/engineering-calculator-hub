import { useMemo, useState } from 'react';
import { wireBudget, type BatteryMission, type MissionResult, type SupplyPath } from '@/lib/batteryMission';
import { fmt } from './Discharge';
import { Quantity } from './Schedule';

type EditorProps = {
  plan: BatteryMission;
  update: (plan: BatteryMission) => void;
  result: MissionResult | null;
  valid: boolean;
};

function StageFlow({ plan, result }: { plan: BatteryMission; result: MissionResult }) {
  const [selected, setSelected] = useState<number | null>(null);
  if (!result.supply) return null;
  const active = selected !== null && selected < plan.stages.length ? selected : result.peakAt;
  const stage = plan.stages[active];
  const {
    inputV,
    dropV,
    lossW,
    conversionLossW: conversionLoss,
    packW,
    marginV,
    atTransferLimit,
  } = result.supply.stages[active];
  const { amps } = result.stages[active];
  const nodes = [
    ['Pack', fmt(packW) + ' W', fmt(plan.voltageV) + ' V'],
    ['DC path', '−' + fmt(lossW) + ' W', fmt(dropV) + ' V drop'],
    ['Converter', '−' + fmt(conversionLoss) + ' W', fmt(inputV) + ' V in'],
    ['Devices', fmt(stage.loadW) + ' W', fmt(stage.minutes) + ' min'],
  ];
  return (
    <div className="bm-flow">
      <div className="bm-line">
        <h3>Power by stage</h3>
        <span>{fmt(amps)} A at the pack</span>
      </div>
      <div className="bm-flow-picks no-print" role="group" aria-label="Inspect supply by stage">
        {plan.stages.map((item, i) => (
          <button key={i} aria-pressed={active === i} onClick={() => setSelected(i)}>
            {i + 1} · {item.name}
            {i === result.peakAt ? ' ↑' : ''}
          </button>
        ))}
      </div>
      <div className="bm-flow-nodes">
        {nodes.map(([title, value, note], i) => (
          <div key={title}>
            <span>{title}</span>
            <strong>{value}</strong>
            <small>{note}</small>
            {i !== nodes.length - 1 && (
              <svg width="24" height="16" viewBox="0 0 24 16" aria-hidden="true">
                <path
                  d="M1 8h20m-6-6 6 6-6 6"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  fill="none"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </div>
        ))}
      </div>
      <div className="bm-flow-ribbon" aria-hidden="true">
        {[lossW, conversionLoss, stage.loadW].map((w, i) => (
          <span key={i} style={{ flexGrow: w / packW }} />
        ))}
      </div>
      <div className="bm-flow-caption" aria-live="polite" data-issue={marginV <= 0 || atTransferLimit}>
        <strong>
          {stage.name} · {fmt(inputV)} V at the converter
        </strong>
        <span>
          {marginV < 0
            ? fmt(-marginV) + ' V below minimum'
            : marginV === 0
              ? 'At minimum voltage'
              : fmt(marginV) + ' V above minimum'}
          {atTransferLimit ? ' · At peak transfer power' : ''}
        </span>
      </div>
    </div>
  );
}

const inputs = [
  ['wireMohm', 'Wire loop', 'mΩ'],
  ['contactMohm', 'Connectors', 'mΩ'],
  ['boardMohm', 'PCB traces', 'mΩ'],
  ['minInputV', 'Minimum converter input', 'V'],
] as const;
export default function Supply({ plan, update, result, valid }: EditorProps) {
  const path = plan.supply;
  const [disabledPath, setDisabledPath] = useState<SupplyPath>();
  const budget = useMemo(() => (path && valid ? wireBudget(plan) : null), [path, plan, valid]);
  function edit(field: keyof SupplyPath, value: number) {
    if (path) update({ ...plan, supply: { ...path, [field]: value } });
  }
  function toggle() {
    const next = { ...plan };
    if (path) {
      setDisabledPath(path);
      delete next.supply;
    } else next.supply = disabledPath ?? { wireMohm: 0, contactMohm: 0, boardMohm: 0, minInputV: 0 };
    update(next);
  }
  return (
    <section className="bm-box bm-supply no-print">
      <div className="bm-line">
        <h2>DC supply path</h2>
        <label className="bm-switch">
          <input type="checkbox" checked={!!path} onChange={toggle} /> Include path losses
        </label>
      </div>
      {!path ? (
        <p>
          This assumes a direct connection to the converter. Try <strong>Long cable</strong> to see how
          voltage drop can stop a mission with energy to spare.
        </p>
      ) : (
        <>
          <div className="bm-path-grid">
            <div>
              <div className="bm-fields">
                {inputs.map(([field, label, unit]) => (
                  <div key={field}>
                    {label}
                    <Quantity
                      label={label}
                      unit={unit}
                      nonnegative
                      value={path[field]}
                      change={(value) => edit(field, value)}
                    />
                  </div>
                ))}
              </div>
              <p>
                Enter the total series resistance of each segment, including the return. These losses occur
                before conversion. Use 0 V to omit the input floor.
              </p>
              {result?.supply && (
                <div className="bm-path-sum">
                  <span>{fmt(result.supply.resistanceMohm)} mΩ total</span>
                  <strong>{fmt(result.supply.lossWh)} Wh path loss</strong>
                </div>
              )}
            </div>
            {result ? (
              <StageFlow plan={plan} result={result} />
            ) : (
              <div className="bm-flow bm-path-paused">
                <h3>Power flow unavailable</h3>
                <p>
                  {valid
                    ? 'A stage exceeds the transfer limit. Reduce its load or the series resistance.'
                    : 'Check the inputs above to restore the stage analysis.'}
                </p>
              </div>
            )}
          </div>
          {valid && (
            <div className="bm-budget bm-line">
              <div>
                <strong>
                  {budget === null
                    ? 'Wire changes alone cannot restore all margins'
                    : `Wire budget · ${fmt(budget)} mΩ`}
                </strong>
                <p>
                  {budget === null
                    ? 'Even a zero-resistance wire leaves a constraint. Check peak load, converter threshold and battery limits.'
                    : 'Largest whole mΩ that passes all checks at the current cycle count, holding connectors and PCB fixed. Search capped at 1,000,000 mΩ.'}
                </p>
              </div>
              {budget !== null && budget < path.wireMohm && result?.status !== 'pass' && (
                <button className="hub-secondary" onClick={() => edit('wireMohm', budget)}>
                  Test {fmt(budget)} mΩ wire
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
