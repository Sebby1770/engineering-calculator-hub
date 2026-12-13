import { useState } from 'react';
import { designFields, type DesignResult, type DesignStatus, type DesignMetric } from '@/lib/designEngine';
import type { Case } from '@/lib/designReview';

const labels = { pass: 'Within limits', fail: 'Over limit', invalid: 'Incomplete', limit: 'At limit' };
export function Status({ value }: { value: DesignStatus }) {
  return <span className={'wb-status ' + value}>{labels[value]}</span>;
}
export function fmt(n: number, digits = 3) {
  if (!Number.isFinite(n)) return '—';
  if (n !== 0 && (Math.abs(n) < 0.5 * 10 ** -digits || Math.abs(n) >= 1e7)) return n.toExponential(3);
  return n.toLocaleString('en-US', { maximumFractionDigits: digits });
}
export function signed(n: number) {
  return (n > 0 ? '+' : '') + fmt(n);
}

function Trace({ metric, item }: { metric: DesignMetric; item: Case }) {
  const { result: r, sources } = item;
  const upstream = new Set(metric.sourceIds);
  for (const id of upstream) r.metrics.find((m) => m.id === id)?.sourceIds.forEach((k) => upstream.add(k));
  return (
    <div className="wb-trace">
      <strong>{metric.formula}</strong>
      <p>
        {metric.note} {metric.reference}
      </p>
      <p>
        Raw result{' '}
        <code>
          {metric.decimalValue ?? metric.value} {metric.unit}
        </code>{' '}
        · {metric.quantityKind}
      </p>
      {r.metrics
        .filter((m) => upstream.has(m.id))
        .map((m) => (
          <p key={m.id}>
            {m.label} = {m.value} {m.unit} · {m.formula}
          </p>
        ))}
      {designFields[r.template]
        .filter((f) => upstream.has(f.id))
        .map((f) => {
          const a = sources[f.id];
          return (
            <p key={f.id}>
              <b>{f.label}</b> {r.inputs[f.id]} {f.unit} · {a?.source || f.source} ·{' '}
              {a?.owner || 'Owner unspecified'} · {a?.date || 'Undated'}
            </p>
          );
        })}
      <small>
        Equation {r.equationVersion} · Rules {r.ruleVersion} · Replay tolerance 10⁻¹² × max(1, |value|). Decisions
        use unrounded inputs.
      </small>
    </div>
  );
}

function CheckCard({ item, baseline, id }: { item: Case; baseline: DesignResult; id: string }) {
  const r = item.result;
  const check = r.checks.find((c) => c.id === id)!;
  const base = baseline.checks.find((c) => c.id === id);
  const metric = r.metrics.find((m) => m.id === check.demandId);
  const field = designFields[r.template].find((f) => f.id === check.capacityId);
  const limit = item.sources[check.capacityId];
  const max = Math.max(check.capacity * 1.22, check.demand, base?.demand || 0, Number.EPSILON);
  return (
    <article className={'wb-card wb-check ' + check.status}>
      <div className="wb-row">
        <h3>{check.label}</h3>
        <Status value={check.status} />
      </div>
      <div className="wb-number">
        {signed(check.margin)} <small>{check.unit}</small>
      </div>
      <p>
        {check.margin < 0 ? 'Shortfall' : 'Headroom'} · {fmt(check.demand)} required / {fmt(check.capacity)}{' '}
        available
      </p>
      <div className="wb-meter" aria-hidden="true">
        <div style={{ width: (100 * check.demand) / max + '%' }} />
        <i style={{ left: (100 * check.capacity) / max + '%' }} />
      </div>
      {base && (
        <p className="wb-meta">
          Baseline margin {signed(base.margin)} {base.unit} · Change {signed(check.margin - base.margin)}
        </p>
      )}
      <details>
        <summary>Trace this limit</summary>
        <p>{check.reason}</p>
        <p>
          Margin = {check.capacity} − {metric?.decimalValue ?? check.demand} ≈ {check.margin} {check.unit}
        </p>
        {field && (
          <p>
            Limit from {limit?.source || field.source} · {limit?.owner || 'Owner unspecified'} ·{' '}
            {limit?.date || 'Undated'}
          </p>
        )}
        {metric && <Trace metric={metric} item={item} />}
      </details>
    </article>
  );
}

function Capacity({ r, base }: { r: DesignResult; base: DesignResult }) {
  const at = (id: string) => r.metrics.find((m) => m.id === id)?.value;
  const ceiling = at('rangeCeiling');
  const nominal = at('nominalCeiling');
  const hard = at('hardCeiling');
  if (ceiling == null || nominal == null || hard == null) return null;
  const scale = Math.max(base.inputs.powerKw || 0, r.inputs.powerKw, hard, 1) * 1.04;
  const series = [
    ['Across range', ceiling],
    ['Nominal', nominal],
    ['Combined bound', hard],
  ] as const;
  return (
    <article className="wb-card wb-capacity">
      <div className="wb-row">
        <h3>Rack power ceilings</h3>
        <span className="wb-meta">│ Proposal {fmt(r.inputs.powerKw)} kW</span>
      </div>
      {series.map(([label, n]) => (
        <div key={label} className="wb-bar">
          <span>{label}</span>
          <div>
            <span style={{ width: (100 * n) / scale + '%' }} />
            <i style={{ left: (100 * r.inputs.powerKw) / scale + '%' }} />
          </div>
          <b>{fmt(n)} kW</b>
        </div>
      ))}
      <p>
        Water demand peaks at {fmt(r.inputs.maxCapturePct)}% capture. Air demand peaks at{' '}
        {fmt(r.inputs.minCapturePct)}%. The combined bound allows any split.
      </p>
    </article>
  );
}

export default function Decision({ baseline, candidate }: { baseline: Case; candidate: Case }) {
  const [mode, setMode] = useState<'nominal' | 'range'>('range');
  const r = candidate.result;
  const base = baseline.result;
  const rack = r.template === 'rack';
  if (r.status === 'invalid' || base.status === 'invalid') {
    return (
      <div role="status" className="wb-card">
        <h2>Review blocked</h2>
        {[base, r].map(
          (result, i) =>
            result.status === 'invalid' && (
              <div key={i}>
                <h3>{i ? 'Proposal' : 'Baseline'}</h3>
                {Array.from(new Set([...Object.values(result.errors), ...result.reasons])).map((msg) => (
                  <p key={msg}>{msg}</p>
                ))}
              </div>
            ),
        )}
        <p>Correct the highlighted inputs to calculate both cases. No previous result is used.</p>
      </div>
    );
  }
  const selected = rack ? mode : 'nominal';
  const checks = r.checks.filter((c) => c.mode === selected);
  const failing = r.checks.filter((c) => c.status === 'fail');
  const headline = failing.length
    ? rack && r.nominalStatus === 'pass'
      ? 'Nominal passes. The range fails.'
      : rack
        ? 'Cooling capacity exceeded'
        : 'Shaft limits exceeded'
    : r.status === 'limit'
      ? 'No headroom at the limit'
      : 'Within the modelled limits';
  const primary =
    failing.find((c) => c.mode === 'nominal') || failing[0] || r.checks.find((c) => c.status === 'limit');
  return (
    <div className="wb-results">
      <section className="wb-summary" aria-live="polite" aria-atomic="true">
        <div className="wb-kicker">
          {rack
            ? fmt(base.inputs.powerKw) + ' → ' + fmt(r.inputs.powerKw) + ' kW'
            : fmt(base.inputs.teeth2) + ' → ' + fmt(r.inputs.teeth2) + ' driven teeth'}{' '}
          · Screening result
        </div>
        <h2>{headline}</h2>
        <p>
          {primary
            ? primary.reason
            : 'All checked demands have positive headroom. Verify the assumptions before using this result.'}
        </p>
        <div className="wb-verdicts">
          <div>
            Baseline <Status value={base.status} />
          </div>
          <div>
            Nominal <Status value={r.nominalStatus} />
          </div>
          {rack && (
            <div>
              {fmt(r.inputs.minCapturePct)}–{fmt(r.inputs.maxCapturePct)}% <Status value={r.rangeStatus} />
            </div>
          )}
        </div>
      </section>
      <div className="wb-row wb-section">
        <h2>Constraint margins</h2>
        {rack && (
          <div className="wb-switch">
            {(['nominal', 'range'] as const).map((k) => (
              <button key={k} aria-pressed={k === mode} onClick={() => setMode(k)}>
                {k === 'range' ? 'Worst case' : 'Nominal'}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="wb-pair">
        {checks.map((c) => (
          <CheckCard key={c.id} item={candidate} baseline={base} id={c.id} />
        ))}
      </div>
      {rack && <Capacity r={r} base={base} />}
      {!rack && (
        <article className="wb-card">
          <h3>Gear output → shaft input</h3>
          <p>
            Torque is linked directly in N·m. Changing the gear ratio updates the shaft stress and twist together.
          </p>
        </article>
      )}
      <section className="wb-card wb-evidence">
        <h2>Calculation evidence</h2>
        <p>Expand any quantity to see its equation, inputs and source. Values below are rounded for display.</p>
        <table>
          <thead>
            <tr>
              <th>Quantity</th>
              <th>Baseline</th>
              <th>Proposal</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {r.metrics.map((m) => {
              const before = base.metrics.find((b) => b.id === m.id);
              return (
                <tr key={m.id}>
                  <td>
                    <a
                      href={'#trace-' + m.id}
                      onClick={() => {
                        const d = document.getElementById('trace-' + m.id) as HTMLDetailsElement;
                        d.open = true;
                      }}
                    >
                      {m.label}
                    </a>{' '}
                    <small>{m.unit}</small>
                  </td>
                  <td>{before ? fmt(before.value) : '—'}</td>
                  <td>{fmt(m.value)}</td>
                  <td>{before ? signed(m.value - before.value) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {r.metrics.map((m) => (
          <details key={m.id} id={'trace-' + m.id}>
            <summary>
              {m.label} · {fmt(m.value)} {m.unit}
            </summary>
            <Trace metric={m} item={candidate} />
          </details>
        ))}
        <details>
          <summary>Reference case and model boundary</summary>
          <p>
            {rack
              ? 'For 90 kW at 80% capture, 72 kW goes to water and 18 kW to air. With a 10 K rise and 4.18 kJ/(kg·K), the water path needs 72 / 41.8 = 1.722488… kg/s. At 75% capture, the air path needs 22.5 kW. These endpoints assume fixed simultaneous allocations.'
              : 'For an ideal 20 to 40 tooth pair at 50 N·m, the shaft receives 100 N·m. At 60 driven teeth, stress and twist both increase by 50% at unchanged geometry.'}
          </p>
        </details>
        <h3>Assumptions and warnings</h3>
        {[...new Set([...base.warnings, ...r.warnings])].map((w) => (
          <p key={w}>{w}</p>
        ))}
      </section>
    </div>
  );
}
