'use client';

import { useState } from 'react';

export default function ShareButton({ title, url }: { title: string; url?: string }) {
  const [status, setStatus] = useState('');
  const [manualUrl, setManualUrl] = useState('');

  const share = async () => {
    const shareUrl = url ?? window.location.href;
    setStatus('');
    setManualUrl('');

    if (navigator.share) {
      try {
        await navigator.share({ title, url: shareUrl });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setStatus('Link copied');
    } catch {
      setManualUrl(shareUrl);
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={share}
        aria-label="Share calculator"
        className="inline-flex items-center gap-1.5 rounded-md border border-surface-300 px-3 py-1.5 text-xs font-medium text-surface-600 transition-colors hover:bg-surface-100 dark:border-surface-700 dark:text-surface-300 dark:hover:bg-surface-800"
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>
        Share
      </button>
      <span className="ml-2 text-xs text-surface-600 dark:text-surface-300" role="status">{status}</span>
      {manualUrl && (
        <label className="mt-2 block text-sm text-surface-700 dark:text-surface-300">
          Copy calculator link
          <input type="url" readOnly value={manualUrl} onFocus={(event) => event.target.select()} className="mt-1 block w-full rounded-md border border-surface-300 bg-white p-2 text-sm dark:border-surface-600 dark:bg-surface-900" />
        </label>
      )}
    </div>
  );
}
