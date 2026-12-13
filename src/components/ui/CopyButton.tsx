'use client';

import { useState } from 'react';

export default function CopyButton({ text }: { text: string }) {
  const [copiedText, setCopiedText] = useState('');
  const [manualText, setManualText] = useState('');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(text);
      setManualText('');
    } catch {
      setCopiedText('');
      setManualText(text);
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={copy}
        className="inline-flex items-center gap-1.5 rounded-md border border-surface-300 px-3 py-2 text-xs font-semibold text-surface-700 transition-colors hover:bg-surface-100 dark:border-surface-600 dark:text-surface-300 dark:hover:bg-surface-800"
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
        Copy result
      </button>
      <span className="ml-2 text-xs text-surface-600 dark:text-surface-300" role="status">
        {copiedText === text && 'Copied'}
      </span>
      {manualText === text && (
        <label className="mt-2 block text-sm text-surface-700 dark:text-surface-300">
          Select and copy the result
          <textarea readOnly value={text} onFocus={(event) => event.target.select()} className="mt-1 block w-full rounded-md border border-surface-300 bg-white p-2 font-mono text-sm dark:border-surface-600 dark:bg-surface-900" />
        </label>
      )}
    </div>
  );
}
