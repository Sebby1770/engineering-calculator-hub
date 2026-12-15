'use client';

import { useRef, useState } from 'react';
import { countAction } from '@/lib/pilotCounts';
import { MAX_COLLECTION_REVIEWS, type LocalReview } from '@/lib/designReview';
import {
  MAX_BUNDLE_BYTES,
  encodeProjectBundle,
  importProjectBundle,
  outsideParents,
  readProjectBundle,
} from '@/lib/projectBundle';
import { safeFileName, type WorkspaceDocument, type WorkspaceProject } from '@/lib/workspace';

type Preview = Awaited<ReturnType<typeof readProjectBundle>> & { text: string };
type Props = {
  workspace: WorkspaceDocument;
  project: WorkspaceProject;
  items: LocalReview[];
  loading: boolean;
  onImported: (next: WorkspaceDocument) => void;
};

function summary(project: WorkspaceProject) {
  const count = project.entries.length;
  return (project.name || 'Untitled project') + ' · ' + count + (count === 1 ? ' calculation' : ' calculations');
}

export default function ProjectBundle({ workspace, project, items, loading, onImported }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<string[] | null>(null);
  const [redact, setRedact] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Copies with identical contents only need to travel once.
  const records = Array.from(new Map(items.map((item) => [item.file.sha256, item])).values());
  const chosen = records.filter((item) => selected?.includes(item.file.sha256));
  const files = chosen.map((item) => item.file);
  const included = preview?.reviews.length ?? chosen.length;
  const omitted = preview ? preview.manifest.omitted : records.length - chosen.length;
  const external = preview ? preview.manifest.outsideParents : redact ? [] : outsideParents(files);
  const duplicate = new Set(files.map((file) => file.revision.id)).size !== chosen.length;
  const excess = chosen.length > MAX_COLLECTION_REVIEWS;

  function close() {
    setSelected(null);
    setPreview(undefined);
    setError('');
    setNotice('');
    setRedact(false);
  }

  async function attempt(action: () => Promise<void>) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(e instanceof DOMException
        ? 'The browser could not read the file, check its integrity or save the copy. Keep the original and check available storage.'
        : e instanceof Error ? e.message : 'Unable to process this bundle. Keep the original file.');
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    const text = await encodeProjectBundle(project, chosen, omitted, redact);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    link.download = safeFileName(project.name) + '-bundle.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    countAction('exports');
    close();
    setNotice('Bundle downloaded. Use Import bundle in another workspace to reopen it.');
  }

  async function inspect(file: File) {
    close();
    if (file.size > MAX_BUNDLE_BYTES) throw new Error('The maximum bundle size is 2 MB.');
    const text = await file.text();
    setPreview({ ...await readProjectBundle(text), text });
  }

  return (
    <div className="mt-3 border-t border-[var(--hub-line)] pt-3 text-sm">
      <input
        ref={input}
        className="hidden"
        type="file"
        accept=".json,application/json"
        aria-label="Choose project bundle"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void attempt(() => inspect(file));
        }}
      />
      {!selected && !preview && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="hub-primary disabled:opacity-60"
            disabled={busy || loading}
            onClick={() => {
              close();
              setSelected(records.map((record) => record.file.sha256));
            }}
          >Export bundle</button>
          <button type="button" className="hub-secondary" disabled={busy} onClick={() => input.current?.click()}>
            Import bundle
          </button>
          <span className="text-xs text-[var(--hub-muted)]">One project and selected reviews · JSON up to 2 MB</span>
        </div>
      )}
      {(selected || preview) && (
        <section aria-label="Project bundle preview" className="space-y-3 break-words rounded-lg bg-[var(--hub-tint)] p-3">
          <div>
            <h4 className="font-semibold">{preview ? 'Import bundle preview' : 'Choose reviews to include'}</h4>
            <p className="mt-1 text-[var(--hub-muted)]">{summary(preview?.project ?? project)}</p>
          </div>
          {selected && (
            <>
              {records.length > 0 && (
                <fieldset className="max-h-60 space-y-1 overflow-auto" disabled={busy}>
                  <legend className="sr-only">Saved workbench revisions</legend>
                  {records.map(({ file: { revision: r, sha256 } }) => (
                    <label key={sha256} className="flex cursor-pointer items-start gap-2 rounded-md bg-[var(--hub-panel)] p-2">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={selected.includes(sha256)}
                        onChange={(event) => setSelected(event.target.checked
                          ? [...selected, sha256] : selected.filter((id) => id !== sha256))}
                      />
                      <span className="min-w-0">
                        {r.title} · {r.decision}
                        <span className="block text-xs text-[var(--hub-muted)]">
                          {r.id.slice(0, 8)} · {r.createdAt.slice(0, 10)}
                          {r.parentId && ' · Based on ' + r.parentId.slice(0, 8)}
                          {r.redacted && ' · Redacted'}
                        </span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              )}
              {files.some(({ revision }) => !revision.redacted) && (
                <label className="flex items-start gap-2">
                  <input className="mt-1" type="checkbox" disabled={busy} checked={redact}
                    onChange={(event) => setRedact(event.target.checked)} />
                  Remove workbench review titles, notes, attribution, decisions and parent links
                </label>
              )}
              <p className="text-[var(--hub-muted)]">
                The project, including notes and archived history, and all numeric inputs remain visible.
                Share only with trusted recipients.
              </p>
              {duplicate && <p role="alert">Two selected versions have the same revision ID. Keep just one.</p>}
              {excess && <p role="alert">Select up to {MAX_COLLECTION_REVIEWS} revisions.</p>}
            </>
          )}
          {preview && (
            <>
              <p>
                Project checksum matched. {included > 0 && 'Each included review replayed against its original inputs.'}
                The project and its calculations will open as new drafts. Review decisions stay with their original records.
              </p>
              {preview.reviews.length > 0 && (
                <ul className="max-h-60 space-y-1 overflow-auto">
                  {preview.reviews.map(({ revision: r }) => (
                    <li key={r.id} className="rounded-md bg-[var(--hub-panel)] p-2">
                      {r.title} · {r.decision} · {r.id.slice(0, 8)}
                      {r.parentId && ' · Based on ' + r.parentId.slice(0, 8)}
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[var(--hub-muted)]">Checksums detect changes. Independently verify the sender and any project calculations.</p>
            </>
          )}
          <p role="status" className="font-medium">
            {included} {included === 1 ? 'review' : 'reviews'} included · {omitted} omitted
            {external.length > 0 && ' · Parent revisions outside this file (' + external.map((id) => id.slice(0, 8)).join(', ') + ')'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {preview ? (
              <button type="button" className="hub-primary" disabled={busy} onClick={() => void attempt(async () => {
                const next = await importProjectBundle(localStorage, workspace, preview.text);
                onImported(next);
              })}>Import as copy</button>
            ) : (
              <button type="button" className="hub-primary disabled:opacity-60" disabled={busy || duplicate || excess}
                onClick={() => void attempt(download)}>Download bundle</button>
            )}
            <button type="button" className="hub-secondary" disabled={busy} onClick={close}>Cancel</button>
          </div>
        </section>
      )}
      {error && <p className="mt-2 break-words text-red-700 dark:text-red-300" role="alert">{error}</p>}
      <p role="status" className="mt-2 text-[var(--hub-muted)]">{busy ? 'Checking bundle…' : notice}</p>
    </div>
  );
}
