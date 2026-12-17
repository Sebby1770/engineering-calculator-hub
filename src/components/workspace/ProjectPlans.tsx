'use client';

import Link from 'next/link';
import { useState } from 'react';
import { countAction } from '@/lib/pilotCounts';
import { planners, removeSavedPlan, type LocalPlan } from '@/lib/savedPlans';
import { safeFileName } from '@/lib/workspace';

type Props = {
  projectId: string;
  plans: LocalPlan[];
  recovery: string[];
  onDelete: () => void;
};

function download(text: string, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.download = name + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  countAction('exports');
}

export default function ProjectPlans({ projectId, plans, recovery, onDelete }: Props) {
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function remove(record: LocalPlan) {
    if (!window.confirm('Delete the saved snapshot “' + record.snapshot.title + '” from this project?')) return;
    setNotice('');
    try {
      removeSavedPlan(localStorage, record);
      setError('');
      setNotice('Snapshot deleted.');
      onDelete();
    } catch {
      setError('Could not delete this snapshot. Refresh Workspace and check local storage.');
    }
  }

  return (
    <section id="saved-plans" aria-label="Saved plans" className="mt-3 scroll-mt-20 border-t border-[var(--hub-line)] pt-3">
      <h3 className="font-semibold">Saved plans · {plans.length}</h3>
      <p className="my-2 text-sm text-[var(--hub-muted)]">
        {plans.length ? 'Open a copy to edit. Each save creates a separate snapshot.' : 'Choose a planner and use Save to project to keep a snapshot here.'}
      </p>
      <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium text-[var(--hub-blue)]" aria-label="Project planners">
        {Object.values(planners).map(({ name, pathname }) => (
          <Link key={pathname} className="hover:underline" href={{ pathname, query: { project: projectId } }}>{name} ↗</Link>
        ))}
      </nav>
      {plans.length > 0 && (
        <ul className="mt-3 max-h-80 space-y-2 overflow-auto text-sm">
          {plans.map((record) => {
            const { id, kind, title, text, createdAt } = record.snapshot;
            const planner = planners[kind];
            return (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--hub-tint)] p-3">
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <h4 className="font-semibold">{title}</h4>
                  <p className="mt-1 text-xs text-[var(--hub-muted)]">
                    {planner.name} · <time dateTime={createdAt}>{new Date(createdAt).toLocaleString()}</time>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                  <Link className="py-2 text-[var(--hub-blue)] underline" aria-label={'Open copy of ' + title}
                    href={{ pathname: planner.pathname, query: { project: projectId, savedPlan: id } }}>Open copy</Link>
                  <button type="button" className="py-2 hover:underline" aria-label={'Download JSON for ' + title}
                    onClick={() => download(text, safeFileName(title))}>JSON</button>
                  <button type="button" className="py-2 text-red-700 hover:underline dark:text-red-300"
                    aria-label={'Delete snapshot ' + title} onClick={() => remove(record)}>Delete</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {recovery.length > 0 && (
        <div className="mt-3 rounded-lg border border-[var(--hub-line)] p-3 text-sm" role="alert">
          Some snapshots could not be verified. They remain on this device and are excluded from bundles.
          {recovery.map((raw, index) => (
            <button type="button" key={index} className="mt-2 block underline"
              onClick={() => download(raw, 'snapshot-recovery-' + (index + 1))}>
              Download original snapshot {index + 1}
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {notice && <p role="status" className="mt-2 text-sm">{notice}</p>}
    </section>
  );
}
