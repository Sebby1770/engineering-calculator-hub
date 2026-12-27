import { useEffect, useRef, useState } from 'react';
import ToolIcon from '@/components/ui/ToolIcon';
import { prepareScan, MAX_SIDE, type Study, type Target, type Scan } from '@/lib/designLab';
import type { Axis, Range } from '@/lib/labModels';

function RangeField({
  axes,
  value,
  onChange,
  name,
}: {
  axes: Axis[];
  value: Range;
  onChange: (value: Range) => void;
  name: string;
}) {
  const axis = axes.find((a) => a.key === value.key)!;
  return (
    <fieldset>
      <legend>{name}</legend>
      <label>
        Input
        <select
          value={axis.key}
          onChange={(event) => onChange(axes.find((a) => a.key === event.target.value)!.initial)}
        >
          {axes.map((a) => (
            <option key={a.key} value={a.key}>
              {a.label}
              {a.unit && ' (' + a.unit + ')'}
            </option>
          ))}
        </select>
      </label>
      <div className="lab-range-values">
        {(['start', 'step', 'count'] as const).map((field, i) => (
          <label key={field}>
            {['Start', 'Step', 'Samples'][i]}
            <input
              type="number"
              required
              step={field === 'count' || axis.whole ? 1 : 'any'}
              min={field === 'start' ? axis.min : field === 'count' ? 2 : 0}
              max={field === 'count' ? MAX_SIDE : undefined}
              value={Number.isFinite(value[field]) ? value[field] : ''}
              onChange={(e) => onChange({ ...value, [field]: e.target.valueAsNumber })}
            />
          </label>
        ))}
      </div>
      <p>
        Original · {axis.value} {axis.unit}
      </p>
    </fieldset>
  );
}

export function RangeDialog({
  study,
  apply,
  close,
}: {
  study: Study;
  apply: (s: Scan) => void;
  close: () => void;
}) {
  const [horizontal, setH] = useState(study.horizontal);
  const [vertical, setV] = useState(study.vertical);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const { axes } = study.model;
  let scan: Scan | undefined;
  let error = '';
  try {
    scan = prepareScan(study.model, horizontal, vertical);
  } catch (e) {
    error = e instanceof Error ? e.message : 'Check inputs.';
  }
  return (
    <dialog className="lab-dialog lab-box" aria-label="Edit ranges" ref={ref} onCancel={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (scan) apply(scan);
        }}
      >
        <div className="lab-line">
          <h2>Edit ranges</h2>
          <button type="button" aria-label="Cancel changes" onClick={close}>
            <ToolIcon name="close" />
          </button>
        </div>
        <p>
          Pick two variables. All other inputs stay at their original values. Each axis accepts 2 to{' '}
          {MAX_SIDE} samples.
        </p>
        <div className="lab-ranges">
          <RangeField key="x" axes={axes} value={horizontal} onChange={setH} name="Horizontal axis" />
          <RangeField key="y" axes={axes} value={vertical} onChange={setV} name="Vertical axis" />
        </div>
        {error && (
          <p role="alert" data-status="fail">
            {error}
          </p>
        )}
        {scan && (
          <p role="status">
            Last values · {scan.xs.at(-1)} {scan.x.unit} and {scan.ys.at(-1)} {scan.y.unit}. A new scan resets
            the reserve to zero and clears the shortlist.
          </p>
        )}
        <div className="lab-actions">
          <button
            type="button"
            className="hub-secondary"
            onClick={() => {
              setH(vertical);
              setV(horizontal);
            }}
          >
            Swap axes
          </button>
          <button
            type="button"
            className="hub-secondary"
            onClick={() => {
              setH(axes[0].initial);
              setV(axes[1].initial);
            }}
          >
            Defaults
          </button>
          <button className="hub-primary" disabled={!scan}>
            {scan ? 'Run ' + scan.xs.length * scan.ys.length + ' cases' : 'Run study'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function Reserve({
  study,
  target,
  update,
}: {
  study: Study;
  target: Target;
  update: (value: Target) => void;
}) {
  const [input, setInput] = useState(String(target.minimum));
  if (!study.metrics.length) return null;
  const minimum = Number(input);
  const invalid = input.trim() === '' || !Number.isFinite(minimum) || minimum < 0;
  return (
    <div className="lab-box lab-reserve">
      <h2>Check a reserve</h2>
      <p>
        Require a margin above your chosen value. Every other limit must still pass. This extra requirement
        applies only to this map.
      </p>
      <form
        className="no-print"
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid) update({ metric: target.metric, minimum });
        }}
      >
        <label>
          Margin to display
          <select
            value={target.metric.label}
            onChange={(e) => {
              const metric = study.metrics.find((m) => m.label === e.target.value)!;
              setInput('0');
              update({ metric, minimum: 0 });
            }}
          >
            {study.metrics.map((m) => (
              <option key={m.label} value={m.label}>
                {m.label} ({m.unit})
              </option>
            ))}
          </select>
        </label>
        <div className="lab-line">
          <label>
            Extra reserve ({target.metric.unit})
            <input
              type="number"
              min="0"
              step="any"
              required
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
          <button className="hub-primary" type="submit" disabled={invalid}>
            Apply
          </button>
        </div>
      </form>
      <p role="status">
        <b>
          In use · {target.metric.label} &gt; {target.minimum} {target.metric.unit}
        </b>
        {invalid ? ' · Enter zero or more.' : minimum !== target.minimum ? ' · Changes pending.' : ''}
      </p>
    </div>
  );
}
