import { MAX_PINS } from '@/lib/labTradeoffs';
import type { GoalControls } from './Tradeoffs';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import SavePlan from '@/components/workspace/SavePlan';
import ToolIcon from '@/components/ui/ToolIcon';
import { stageDesign } from '@/lib/labTransfer';
import { planners } from '@/lib/savedPlans';
import { signedValue, statusNames, formatValue } from '@/lib/planChecks';
import { atReserve, marginOf, type MapPoint, type Study, type Target } from '@/lib/designLab';
import { measure } from './Map';

export default function Inspector({
  study,
  current,
  target,
  reportError,
  preferences,
  update,
}: GoalControls & {
  study: Study;
  current: MapPoint;
  target: Target;
  reportError: (msg: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const { x, y, model } = study;
  const { kind } = model.source;
  const { baseline } = model;
  const router = useRouter();
  const { pins } = preferences;
  const pinned = pins.includes(current.index);
  const full = !pinned && pins.length >= MAX_PINS;
  const blocked = current.status === 'invalid';
  const encode = () => model.encode(x.key, current.x, y.key, current.y);
  const open = (original = false) => {
    try {
      const text = original ? model.original() : encode();
      const id = stageDesign(sessionStorage, { kind, text, caseIndex: 0 });
      router.push(planners[kind].pathname + '?lab=' + id);
    } catch (e) {
      reportError(
        e instanceof Error && !(e instanceof DOMException)
          ? e.message
          : 'Tab storage is unavailable. Download the study or save to a project.',
      );
    }
  };
  const relevant = (c: MapPoint['checks'][number]) =>
    c.label === target.metric.label ? 2 : c.status !== 'pass' ? 1 : 0;
  const checks = [...current.checks].sort((a, b) => relevant(b) - relevant(a));
  const show = Math.max(4, checks.filter((c) => relevant(c) > 0).length);
  const selected = target.metric.label;
  const atSource = current.x === x.value && current.y === y.value;
  const width = current.buffer * 2 + 1;
  const extra =
    target.minimum > 0 &&
    current.margin !== undefined &&
    (current.margin < target.minimum || atReserve(current.margin, target.minimum));
  const issue = checks.find((c) => c.status !== 'pass');
  return (
    <section className="lab-box lab-inspect">
      <div aria-live="polite" aria-atomic="true">
        <div className="lab-line">
          <div className="lab-tag">{atSource ? 'Original point' : 'Selected point'}</div>
          <strong className="lab-verdict" data-status={current.verdict}>
            {statusNames[current.verdict]}
          </strong>
        </div>
        <div className="map-pair">
          <div>
            <span>{x.label}</span>
            <b>{measure(x, current.x)}</b>
          </div>
          <div>
            <span>{y.label}</span>
            <b>{measure(y, current.y)}</b>
          </div>
        </div>
        {blocked ? (
          <p data-status="invalid">{current.error}</p>
        ) : (
          <>
            <p className="lab-metric" data-status={current.verdict}>
              <strong>{current.margin === undefined ? '—' : signedValue(current.margin)}</strong>{' '}
              {target.metric.unit}
            </p>
            <div className="metric-label">
              {selected} margin · required &gt; {target.minimum} {target.metric.unit}
            </div>
            <p>
              {extra
                ? 'Does not clear the added reserve. The planner itself reads “' +
                  statusNames[current.status] +
                  '”.'
                : issue
                  ? issue.label +
                    ' ' +
                    (issue.margin === 0
                      ? 'is exactly at its limit.'
                      : 'is short by ' + formatValue(-issue.margin) + ' ' + issue.unit + '.')
                  : current.buffer
                    ? 'All ' +
                      width * width +
                      ' samples in the surrounding ' +
                      width +
                      ' × ' +
                      width +
                      ' square fit.'
                    : 'This point passes. A neighbour fails or lies outside the tested range.'}
            </p>
          </>
        )}
      </div>
      {checks.length > 0 && (
        <table>
          <caption className="sr-only">Constraint margins for original and selected designs</caption>
          <thead>
            <tr>
              <th>Margin</th>
              <th>Original</th>
              <th>Selected</th>
            </tr>
          </thead>
          <tbody>
            {checks.slice(0, showAll ? undefined : show).map((c, i) => {
              const before = marginOf(baseline, c);
              return (
                <tr key={i}>
                  <th scope="row">
                    {c.label} <span>{c.unit}</span>
                  </th>
                  <td>{before === undefined ? '—' : signedValue(before)}</td>
                  <td data-status={c.status}>{signedValue(c.margin)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {checks.length > show && (
        <button className="lab-link no-print" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}>
          {showAll ? 'Show key margins' : 'Show all ' + checks.length + ' margins'}
        </button>
      )}
      <div className="trade-pin no-print">
        <button
          className="lab-link"
          aria-pressed={pinned}
          disabled={full}
          onClick={() =>
            update({
              ...preferences,
              pins: pinned ? pins.filter((i) => i !== current.index) : [...pins, current.index],
            })
          }
        >
          {pinned ? '− Remove from shortlist' : full ? 'Shortlist full' : '+ Add to shortlist'}
        </button>
        {pins.length > 0 ? (
          <a href="#lab-shortlist" className="lab-link">
            Compare {pins.length} ↓
          </a>
        ) : (
          <span>Up to {MAX_PINS}</span>
        )}
      </div>
      <div className="lab-actions no-print">
        <button type="button" disabled={blocked} className="hub-primary" onClick={() => open()}>
          Open in planner <ToolIcon name="arrow" size={15} />
        </button>
        <SavePlan
          saveOnly
          kind={kind}
          title={(model.name + ' · ' + measure(x, current.x) + ' / ' + measure(y, current.y)).slice(0, 120)}
          disabled={blocked}
          encode={encode}
          onOpen={() => {}}
        />
      </div>
      <p className="inspector-foot">
        Open or save a copy with the starting design pinned for comparison.{' '}
        <button className="lab-link no-print" onClick={() => open(true)}>
          Open original
        </button>
      </p>
    </section>
  );
}
