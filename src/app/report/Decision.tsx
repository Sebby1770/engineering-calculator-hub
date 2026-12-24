import { useState } from 'react';
import {
  decisionOptions,
  encodeDecisionReport,
  fieldLimits,
  type DecisionFields,
  type DecisionRecord,
} from '@/lib/decisionReport';
import { scenarioLabel, statusNames, type selectedCases } from '@/lib/projectReport';
import type { LoadedReport } from './Report';

const initial: DecisionFields = { outcome: 'draft', reviewer: '', notes: '', assumptions: '' };
type Selection = ReturnType<typeof selectedCases>;

function DecisionPrint({
  review,
  selection,
  record,
  edited,
}: {
  review: DecisionFields;
  selection: Selection;
  record?: DecisionRecord;
  edited: boolean;
}) {
  return (
    <section className="decision-print report-print" aria-label="Decision summary">
      <div className="report-line">
        <h2>{decisionOptions[review.outcome]}</h2>
        <b>
          {record
            ? 'File · ' + record.createdAt.slice(0, 16).replace('T', ' ') + ' UTC'
            : edited
              ? 'Edited copy · Download to record changes'
              : 'Working copy'}
        </b>
      </div>
      {review.reviewer && (
        <p>
          <b>Reviewer</b> · {review.reviewer}
        </p>
      )}
      {review.notes && (
        <div>
          <h3>Review notes</h3>
          <p>{review.notes}</p>
        </div>
      )}
      {review.assumptions && (
        <div>
          <h3>Assumptions</h3>
          <p>{review.assumptions}</p>
        </div>
      )}
      {selection.length > 0 && (
        <table>
          <caption className="sr-only">Selected cases in this decision</caption>
          <thead>
            <tr>
              <th>Plan or review</th>
              <th>Selected case</th>
              <th>Result</th>
              <th>Source SHA-256</th>
            </tr>
          </thead>
          <tbody>
            {selection.map(({ item, scenario, index }, i) => (
              <tr key={i}>
                <th scope="row">{item.title}</th>
                <td>{scenarioLabel(item, index)}</td>
                <td>{statusNames[scenario.status]}</td>
                <td>{item.sha256.slice(0, 12)}…</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {record && <p className="decision-digest">Decision SHA-256 · {record.sha256}</p>}
      <p className="report-hint">
        Each case is checked independently. A reviewer name is self-reported. Reopen the decision file in
        Project report to check the inputs.
      </p>
    </section>
  );
}

export default function Decision({
  data,
  selection,
  onDownload,
  onRestore,
}: {
  data: LoadedReport;
  selection: Selection;
  onDownload: (contents: string) => void;
  onRestore: (choices: number[]) => void;
}) {
  const [open, setOpen] = useState(!!data.decision);
  const [review, setReview] = useState(data.decision?.review ?? initial);
  const [last, setLast] = useState(data.decision);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const choices = selection.map((r) => r.index);
  const dirty =
    !!last &&
    (choices.some((index, i) => index !== last.choices[i]) ||
      (Object.keys(review) as (keyof DecisionFields)[]).some((key) => review[key] !== last.review[key]));
  const record = dirty ? undefined : last;
  const count = selection.length;
  const cases = count + (count === 1 ? ' selected case' : ' selected cases');
  const checks = selection.filter((r) => r.scenario.status !== 'pass').length;
  function change(patch: Partial<DecisionFields>) {
    setReview({ ...review, ...patch });
    setError('');
  }
  async function save() {
    setBusy(true);
    setError('');
    try {
      const { text, decision } = await encodeDecisionReport(
        await data.getBundle(),
        choices,
        review,
        data.partial,
      );
      onDownload(text);
      setLast(decision);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not create a decision file. Your edits remain in this report.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="decision-panel no-print" aria-label="Decision record">
        <button
          type="button"
          className="decision-toggle"
          aria-expanded={open}
          aria-controls="decision-form"
          onClick={() => setOpen(!open)}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="24"
            height="24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
            strokeLinecap="round"
          >
            <path d="M14 3H5v18h14V8l-5-5ZM14 3v5h5M9 11h3m-3 4 2.2 2 4.4-4.5" />
          </svg>
          <span>Decision record</span>
          <small>
            {dirty
              ? 'Edited copy'
              : last || review !== initial
                ? decisionOptions[review.outcome]
                : 'Add notes and save the selected cases'}
          </small>
          <span aria-hidden="true">{open ? '−' : '+'}</span>
        </button>
        <div hidden={!open} id="decision-form">
          <div className="decision-content">
            <div className="decision-context" role="status">
              {cases} · {checks} requiring attention
              {data.evidence.length > 0 &&
                ' · ' +
                  data.evidence.length +
                  (data.evidence.length === 1 ? ' calculation record' : ' calculation records')}
              {dirty && (
                <p>Edited copy. Check the reviewer and notes against the current cases before sharing.</p>
              )}
              {record && (
                <p className="decision-digest">
                  {record === data.decision ? 'File verified' : 'File prepared'} ·{' '}
                  {record.createdAt.slice(0, 16).replace('T', ' ')} UTC · SHA-256 {record.sha256.slice(0, 16)}
                  …
                </p>
              )}
            </div>
            <div className="decision-fields">
              <label>
                Decision
                <select
                  value={review.outcome}
                  onChange={(e) => change({ outcome: e.target.value as DecisionFields['outcome'] })}
                >
                  {Object.entries(decisionOptions).map(([value, label]) => (
                    <option value={value} key={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Reviewer (optional)
                <input
                  value={review.reviewer}
                  autoComplete="off"
                  maxLength={fieldLimits.reviewer}
                  onChange={(e) => change({ reviewer: e.target.value })}
                  placeholder="Name or review team"
                />
              </label>
              <label>
                Review notes
                <textarea
                  rows={3}
                  value={review.notes}
                  maxLength={fieldLimits.notes}
                  onChange={(e) => change({ notes: e.target.value })}
                  placeholder="Why these cases? What still needs testing?"
                />
              </label>
              <label>
                Assumptions
                <textarea
                  rows={3}
                  value={review.assumptions}
                  maxLength={fieldLimits.assumptions}
                  onChange={(e) => change({ assumptions: e.target.value })}
                  placeholder="Operating limits, data sources or missing evidence"
                />
              </label>
            </div>
            <div className="decision-footer">
              <p className="report-hint">
                Download before leaving to keep edits. The file includes the full project, every included
                alternative, review history and these notes. Check for private details before sharing.
              </p>
              <div className="report-actions">
                {last && dirty && (
                  <button
                    type="button"
                    className="report-action"
                    disabled={busy}
                    onClick={() => {
                      setReview(last.review);
                      onRestore(last.choices);
                      setError('');
                    }}
                  >
                    Restore saved decision
                  </button>
                )}
                <button type="button" className="hub-primary" aria-busy={busy} disabled={busy} onClick={save}>
                  {busy ? 'Preparing file…' : 'Download decision ↓'}
                </button>
              </div>
            </div>
            {error && (
              <p role="alert" className="report-warning">
                {error}
              </p>
            )}
          </div>
        </div>
      </section>
      <DecisionPrint review={review} selection={selection} record={record} edited={dirty} />
    </>
  );
}
