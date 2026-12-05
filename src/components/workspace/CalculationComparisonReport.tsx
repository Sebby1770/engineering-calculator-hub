'use client';

import { useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { ComparisonRow } from '@/lib/calculationComparison';
import type { WorkspaceEntry } from '@/lib/workspace';
import styles from './CalculationComparisonReport.module.css';

interface ReportProps {
  projectName: string;
  baseline: WorkspaceEntry;
  candidate: WorkspaceEntry;
  rows: ComparisonRow[];
  unavailable: string[];
}

const reviewLabels = { draft: 'Draft', 'ready-for-review': 'Ready for review', reviewed: 'Reviewed' };
const statusLabels = { added: 'Added', removed: 'Removed', changed: 'Changed', unchanged: 'Unchanged' };
const timestamp = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' });

function CaptureDetails({ title, entry }: { title: string; entry: WorkspaceEntry }) {
  return (
    <section className={styles.capture}>
      <h2>{title}</h2>
      <p>{timestamp.format(new Date(entry.createdAt))} UTC</p>
      <p>{reviewLabels[entry.reviewStatus ?? 'draft']}
        {entry.reviewedBy && ` · ${entry.reviewedBy}`}
        {entry.reviewedAt && ` · ${timestamp.format(new Date(entry.reviewedAt))} UTC`}
      </p>
      <p className={styles.reference}>Capture ID {entry.id}</p>
    </section>
  );
}

export default function CalculationComparisonReport({ projectName, baseline, candidate, rows, unavailable }: ReportProps) {
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    const finishPrint = () => setPrinting(false);
    window.addEventListener('afterprint', finishPrint);
    return () => window.removeEventListener('afterprint', finishPrint);
  }, []);

  function printReport() {
    // Print snapshots the DOM synchronously in some browsers.
    flushSync(() => setPrinting(true));
    window.print();
  }

  const changedCount = rows.filter((row) => row.status !== 'unchanged').length;

  return (
    <>
      <button type="button" onClick={printReport} className="no-print rounded-lg bg-surface-950 px-3 py-2 text-sm font-semibold text-white hover:bg-surface-800 dark:bg-white dark:text-surface-950 dark:hover:bg-surface-100">
        Print change report
      </button>
      {printing && createPortal(
        <article className={styles.report} aria-label="Calculation change report">
          <div className={styles.intro}>
            <p className={styles.project}>{projectName}</p>
            <h1>Calculation change report</h1>
            <p className={styles.tool}>{candidate.calculatorTitle}</p>
            <p>{changedCount} of {rows.length} recorded fields differ between the two captures.</p>
          </div>
          <div className={styles.captures}>
            <CaptureDetails title="Baseline" entry={baseline} />
            <CaptureDetails title="Candidate" entry={candidate} />
          </div>
          {unavailable.length > 0 && <p className={styles.notice}>Evidence missing from one or both captures includes {unavailable.join(', ')}.</p>}
          <table className={styles.evidence}>
            <thead>
              <tr><th scope="col">Field</th><th scope="col">Baseline</th><th scope="col">Candidate</th><th scope="col">Change</th></tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>
                  <th scope="row"><span className={styles.group}>{row.group}</span>{row.label}</th>
                  <td>{row.before === null ? '—' : row.before || '(empty)'}</td>
                  <td>{row.after === null ? '—' : row.after || '(empty)'}</td>
                  <td className={row.status === 'unchanged' ? styles.unchanged : styles.changed}>{statusLabels[row.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>, document.body)}
    </>
  );
}
