import { countAction } from '@/lib/pilotCounts';
import { designFields, type DesignResult } from '@/lib/designEngine';
import type { Transfer } from '@/lib/designReview';
import { fmt, signed, Status } from './Decision';

function download(file: Transfer) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
  link.download = 'review-' + file.revision.id.slice(0, 8) + (file.revision.redacted ? '-redacted' : '') + '.json';
  link.click();
  countAction('exports');
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function Limits({ result }: { result: DesignResult }) {
  return (
    <table>
      <thead>
        <tr>
          <th>Check</th>
          <th>Demand</th>
          <th>Limit</th>
          <th>Margin</th>
        </tr>
      </thead>
      <tbody>
        {result.checks.map((c) => (
          <tr key={c.id}>
            <td>
              {c.label} ({c.unit})<br />
              <Status value={c.status} />
            </td>
            <td>{fmt(c.demand, 6)}</td>
            <td>{fmt(c.capacity, 6)}</td>
            <td>{signed(c.margin)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Handoff({
  file,
  importing,
  onClose,
  onImport,
  onRedact,
  busy,
  message,
}: {
  file: Transfer;
  importing: boolean;
  onClose: () => void;
  onImport: () => void;
  onRedact?: (redacted: boolean) => void;
  busy: boolean;
  message: string;
}) {
  const r = file.revision;
  return (
    <section className="wb-card wb-report" aria-label="Review preview">
      <div className="wb-row no-print">
        <h2>{importing ? 'Replay matched · Import preview' : 'Export preview'}</h2>
        <button className="wb-btn" onClick={onClose}>
          Back to design
        </button>
      </div>
      <div className="wb-disclose no-print">
        <p>
          Both cases include all numeric inputs, units, limits and results. Only share this file with recipients
          you trust.
        </p>
        {onRedact && (
          <label>
            <input
              type="checkbox"
              checked={r.redacted}
              disabled={busy}
              onChange={(e) => onRedact(e.target.checked)}
            />{' '}
            Remove names, title, sources, dates of observation, notes and review decision
          </label>
        )}
      </div>
      <div className="wb-row no-print">
        {importing ? (
          <button disabled={busy} className="wb-btn primary" onClick={onImport}>
            Import as local copy
          </button>
        ) : (
          <button disabled={busy} className="wb-btn primary" onClick={() => download(file)}>
            Download JSON
          </button>
        )}
        <button className="wb-btn" disabled={busy} onClick={() => window.print()}>
          Print / Save PDF
        </button>
      </div>
      <p className="no-print" role="status">
        {message}
      </p>
      <div className="wb-kicker">
        Design review · {r.template === 'rack' ? 'Rack cooling' : 'Gear and shaft'} · {r.decision}
      </div>
      <h2>{r.title}</h2>
      <div className="wb-disclose">
        <div className="wb-row">
          <b>
            Baseline <Status value={r.baseline.result.status} />
          </b>
          <b>
            Proposal <Status value={r.candidate.result.nominalStatus} />
          </b>
          {r.template === 'rack' && (
            <b>
              Across range <Status value={r.candidate.result.rangeStatus} />
            </b>
          )}
        </div>
        {r.candidate.result.reasons.map((reason) => (
          <p key={reason}>{reason}</p>
        ))}
      </div>
      <h3>Changed assumptions</h3>
      {designFields[r.template]
        .filter((f) => r.baseline.result.inputs[f.id] !== r.candidate.result.inputs[f.id])
        .map((f) => (
          <p key={f.id}>
            {f.label} · {r.baseline.result.inputs[f.id]} → {r.candidate.result.inputs[f.id]} {f.unit}
          </p>
        ))}
      {designFields[r.template].every(
        (f) => r.baseline.result.inputs[f.id] === r.candidate.result.inputs[f.id],
      ) && <p>All numeric inputs match.</p>}
      <p>
        Revision {r.id} · {r.createdAt}
      </p>
      {r.parentId && <p>Based on {r.parentId}</p>}
      <p>
        Engine {r.engine} · Units {r.unitRegistry} · Equation {r.candidate.result.equationVersion} · Rules{' '}
        {r.candidate.result.ruleVersion}
      </p>
      {r.redacted ? (
        <p>
          <strong>Redacted copy.</strong> Numeric replay only. Private context and attribution were removed.
        </p>
      ) : (
        <>
          <p>Reviewer · {r.reviewer || 'Unassigned'} · Local attribution only</p>
          <p>Rationale · {r.rationale || 'Unspecified'}</p>
          <p>Alternative · {r.alternative || 'Unspecified'}</p>
          <p>Open issues · {r.issues || 'None recorded'}</p>
        </>
      )}
      {(['baseline', 'candidate'] as const).map((key) => {
        const c = r[key];
        return (
          <div className="wb-case" key={key}>
            <h3>
              {key === 'baseline' ? 'Baseline' : 'Proposal'} <Status value={c.result.status} />
            </h3>
            <small>
              Case {r.id}/{key}
            </small>
            <Limits result={c.result} />
            {c.result.warnings.map((w) => (
              <p key={w}>• {w}</p>
            ))}
            <h4>Inputs and sources</h4>
            {designFields[r.template].map((f) => {
              const a = c.sources[f.id];
              return (
                <p key={f.id}>
                  {f.label} · {c.result.inputs[f.id]} {f.unit} ·{' '}
                  {r.redacted
                    ? 'Withheld'
                    : [a?.source || f.source, a?.owner || 'Owner unspecified', a?.date || 'Undated'].join(' · ')}
                </p>
              );
            })}
          </div>
        );
      })}
      <p>
        SHA-256 · <code>{file.sha256}</code>
      </p>
      <p>
        A checksum checks integrity against a trusted copy. Review names are self-reported. This screening model
        does not certify a design.
      </p>
      <details className="no-print">
        <summary>Inspect complete JSON</summary>
        <pre>{JSON.stringify(file, null, 2)}</pre>
      </details>
    </section>
  );
}
