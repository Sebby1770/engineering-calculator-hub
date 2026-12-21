import { evaluateMission, MAX_CYCLES, type BatteryMission, type MissionResult } from '@/lib/batteryMission';
import { fmt, time, verdict } from './Discharge';

type Summary = { plan: BatteryMission; result: MissionResult };
export function Balance({ plan, result }: Summary) {
  const { nominalWh, usableWh, loadWh, lossWh, packWh, marginWh, minimumAh, peakA, peakAt } = result;
  return (
    <section className="bm-box bm-ledger">
      <div className="bm-line">
        <h2>Energy budget</h2>
        <span>Full mission</span>
      </div>
      <div className="bm-bars" aria-hidden="true">
        <div>
          <span style={{ width: (100 * usableWh) / Math.max(nominalWh, packWh) + '%' }} />
          <span style={{ width: (100 * (nominalWh - usableWh)) / Math.max(nominalWh, packWh) + '%' }} />
        </div>
        <div>
          <span style={{ width: (100 * loadWh) / Math.max(nominalWh, packWh) + '%' }} />
          <span style={{ width: (100 * lossWh) / Math.max(nominalWh, packWh) + '%' }} />
          {result.supply && (
            <span style={{ width: (100 * result.supply.lossWh) / Math.max(nominalWh, packWh) + '%' }} />
          )}
        </div>
      </div>
      <dl>
        <div>
          <dt>Usable</dt>
          <dd>{fmt(usableWh)} Wh</dd>
        </div>
        <div>
          <dt>Held back</dt>
          <dd>{fmt(nominalWh - usableWh)} Wh</dd>
        </div>
        <div>
          <dt>Device load</dt>
          <dd>{fmt(loadWh)} Wh</dd>
        </div>
        <div>
          <dt>Conversion loss</dt>
          <dd>{fmt(lossWh)} Wh</dd>
        </div>
        {result.supply && (
          <div>
            <dt>DC path loss</dt>
            <dd>{fmt(result.supply.lossWh)} Wh</dd>
          </div>
        )}
      </dl>
      {result.supply && (
        <p>
          Path loss includes {fmt(result.supply.wireWh)} Wh in the wire loop, {fmt(result.supply.contactWh)}{' '}
          Wh in connectors and {fmt(result.supply.boardWh)} Wh in PCB traces.
        </p>
      )}
      <div className="bm-equations">
        <div className="bm-line">
          <span>Pack demand</span>
          <strong>{fmt(packWh)} Wh</strong>
        </div>
        <div className="bm-line">
          <span>Usable − demand</span>
          <strong data-over={marginWh < 0}>{fmt(marginWh)} Wh</strong>
        </div>
      </div>
      <p>
        The schedule requires about <strong>{fmt(minimumAh)} Ah</strong> at {plan.voltageV} V and peaks at{' '}
        <strong>{fmt(peakA)} A</strong> during {plan.stages[peakAt].name}. Both are thresholds before any
        extra margin.
      </p>
      <details className="no-print">
        <summary>Trace the calculation</summary>
        <p>
          Nominal energy is voltage × rated capacity. The usable fraction leaves {fmt(usableWh)} Wh of{' '}
          {fmt(nominalWh)} Wh.
        </p>
        <p>
          Sum watts × minutes for all stages, multiply by {plan.cycles} and divide by 60. Divide that{' '}
          {fmt(loadWh)} Wh load by {plan.efficiencyPct}% efficiency to get converter input energy. The
          difference is conversion loss.
        </p>
        {result.supply && plan.supply ? (
          <div>
            <p>
              Use the lower current root of P = η × I × (V − I × R), where P is the device load, η is
              efficiency and R is the series path resistance. Converter voltage equals pack voltage minus I ×
              R.
            </p>
            <p>
              In {plan.stages[peakAt].name}, {fmt(peakA)} A crosses {fmt(result.supply.resistanceMohm)} mΩ.
              The converter sees {fmt(result.supply.minInputV)} V with a minimum input of{' '}
              {plan.supply.minInputV} V. Add I² × R losses for each stage to converter input energy to obtain
              pack demand.
            </p>
          </div>
        ) : (
          <p>
            At peak load, divide {plan.stages[peakAt].loadW} W by {plan.voltageV} V and {plan.efficiencyPct}%
            efficiency. The current limit is {plan.currentLimitA} A.
          </p>
        )}
        <p>
          Endurance repeats the cycle until usable energy runs out, including any partial stage. Current
          limits are checked separately. Checks use unrounded inputs.
        </p>
      </details>
    </section>
  );
}

export function CycleCapacity({ plan, result, apply }: Summary & { apply: () => void }) {
  const { maxCycles, marginA, peakAt, marginAtMaxWh, cycleMinutes } = result;
  const currentLimited = marginA <= 0;
  return (
    <section className="bm-box bm-capacity">
      <div className="bm-line">
        <h2>Cycle capacity</h2>
        <strong>
          {fmt(maxCycles)} {maxCycles === 1 ? 'cycle' : 'cycles'}
        </strong>
      </div>
      {maxCycles === 0 ? (
        <p>
          {result.supply && result.supply.marginV <= 0
            ? plan.stages[peakAt].name +
              ' leaves no converter voltage headroom. Reducing the cycle count cannot clear this limit.'
            : result.supply?.atTransferLimit
              ? 'No transfer headroom remains. Reduce peak load or series resistance.'
              : currentLimited
                ? plan.stages[peakAt].name +
                  ' leaves no current headroom. Fewer repeats cannot lower the peak.'
                : 'Even one full cycle leaves no energy reserve. Reduce the load or shorten a stage.'}
        </p>
      ) : (
        <>
          <p>
            {maxCycles === MAX_CYCLES
              ? 'The planner stops at one million cycles.'
              : 'The longest schedule with all margins positive lasts ' +
                time(maxCycles * cycleMinutes) +
                '.'}{' '}
            After {fmt(maxCycles)} {maxCycles === 1 ? 'cycle' : 'cycles'}, {fmt(marginAtMaxWh)} Wh remains.
          </p>
          <div className="bm-tail bm-line no-print">
            <span>{plan.cycles === maxCycles ? 'Already at maximum' : fmt(plan.cycles) + ' requested'}</span>
            <button className="hub-secondary" disabled={maxCycles === plan.cycles} onClick={apply}>
              Use maximum cycles
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export function Comparison({
  plan,
  result,
  comparison,
  savable,
  pin,
  swap,
}: {
  plan: BatteryMission;
  result: MissionResult | null;
  comparison: BatteryMission | null;
  savable: boolean;
  pin: (plan: BatteryMission | null) => void;
  swap: () => void;
}) {
  const previous = comparison ? evaluateMission(comparison) : null;
  return (
    <section className={'bm-box bm-comparison' + (comparison ? '' : ' no-print')}>
      <div className="bm-line">
        <h2>Compare missions</h2>
        <div className="bm-line no-print">
          {comparison && (
            <button className="bm-link" onClick={() => pin(null)}>
              Unpin
            </button>
          )}
          <button className="hub-secondary" disabled={!savable} onClick={comparison ? swap : () => pin(plan)}>
            {comparison ? 'Swap missions' : 'Pin current mission'}
          </button>
        </div>
      </div>
      {comparison && previous && previous.status !== 'invalid' ? (
        <>
          <table>
            <thead>
              <tr>
                <th>Measure</th>
                <th>
                  {' '}
                  Pinned
                  <br />
                  {comparison.name}
                </th>
                <th>
                  Current
                  <br />
                  {plan.name}
                </th>
              </tr>
            </thead>
            <tbody>
              {[
                [
                  'Pack',
                  comparison.voltageV + ' V · ' + comparison.capacityAh + ' Ah',
                  plan.voltageV + ' V · ' + plan.capacityAh + ' Ah',
                ],
                ['Duration', time(previous.totalMinutes), result && time(result.totalMinutes)],
                ['Demand', fmt(previous.packWh) + ' Wh', result && fmt(result.packWh) + ' Wh'],
                ['Reserve', fmt(previous.marginWh) + ' Wh', result && fmt(result.marginWh) + ' Wh'],
                ['Peak current', fmt(previous.peakA) + ' A', result && fmt(result.peakA) + ' A'],
                ['Current margin', fmt(previous.marginA) + ' A', result && fmt(result.marginA) + ' A'],
                ...(plan.supply || comparison.supply
                  ? [
                      [
                        'DC path',
                        previous.supply ? fmt(previous.supply.resistanceMohm) + ' mΩ' : 'Direct',
                        result?.supply ? fmt(result.supply.resistanceMohm) + ' mΩ' : 'Direct',
                      ],
                      [
                        'Path loss',
                        fmt(previous.supply?.lossWh ?? 0) + ' Wh',
                        fmt(result?.supply?.lossWh ?? 0) + ' Wh',
                      ],
                      [
                        'Lowest input',
                        fmt(previous.supply?.minInputV ?? comparison.voltageV) + ' V',
                        fmt(result?.supply?.minInputV ?? plan.voltageV) + ' V',
                      ],
                      [
                        'Voltage margin',
                        previous.supply ? fmt(previous.supply.marginV) + ' V' : '—',
                        result?.supply ? fmt(result.supply.marginV) + ' V' : '—',
                      ],
                    ]
                  : []),
                ['Maximum cycles', fmt(previous.maxCycles), result && fmt(result.maxCycles)],
                ['Endurance', time(previous.enduranceMinutes), result && time(result.enduranceMinutes)],
                ['Result', verdict[previous.status], result ? verdict[result.status] : verdict.invalid],
              ].map(([label, a, b]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{a}</td>
                  <td>{result ? b : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {result && result.packWh === previous.packWh && <p>Both missions require the same pack energy.</p>}
          {result && result.packWh !== previous.packWh && (
            <p>
              The current mission needs <strong>{fmt(Math.abs(result.packWh - previous.packWh))} Wh</strong>{' '}
              {result.packWh < previous.packWh ? 'less' : 'more'} pack energy than the pinned mission.
            </p>
          )}
        </>
      ) : previous?.status === 'invalid' ? (
        <p>
          Pinned mission · {comparison?.name}. {previous.error} Swap missions to inspect its inputs.
        </p>
      ) : (
        <p>
          Pin this design, then edit the pack or load an example. Compare energy and current margins side by
          side. Both missions travel together in the exported file.
        </p>
      )}
    </section>
  );
}

export function PrintInputs({ plan, result }: Summary) {
  return (
    <section className="bm-print">
      <h2>
        {plan.name} · {plan.cycles} {plan.cycles === 1 ? 'cycle' : 'cycles'}
      </h2>
      <p>
        {plan.voltageV} V · {plan.capacityAh} Ah · {plan.usablePct}% usable · {plan.efficiencyPct}% efficiency
        · {plan.currentLimitA} A limit
      </p>
      {plan.supply && (
        <p>
          Supply path · {plan.supply.wireMohm} mΩ wire + {plan.supply.contactMohm} mΩ connectors +{' '}
          {plan.supply.boardMohm} mΩ PCB · {plan.supply.minInputV} V minimum converter input
        </p>
      )}
      <table>
        <thead>
          <tr>
            <th>Stage</th>
            <th>Time</th>
            <th>Load</th>
            <th>Pack per cycle</th>
            <th>Current</th>
            {result.supply && (
              <>
                <th>Path loss</th>
                <th>Drop</th>
                <th>Input</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {plan.stages.map((s, i) => (
            <tr key={i}>
              <th scope="row">{s.name}</th>
              <td>{s.minutes} min</td>
              <td>{s.loadW} W</td>
              <td>{fmt(result.stages[i].packWh)} Wh</td>
              <td>{fmt(result.stages[i].amps)} A</td>
              {result.supply && (
                <>
                  <td>{fmt(result.supply.stages[i].lossW)} W</td>
                  <td>{fmt(result.supply.stages[i].dropV)} V</td>
                  <td>{fmt(result.supply.stages[i].inputV)} V</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
