'use client';

interface CalcResultProps {
  label?: string;
  value: string;
  detail?: string;
}

export default function CalcResult({ label = 'Result', value, detail }: CalcResultProps) {
  return (
    <div role="status" aria-atomic="true" className="mt-4 min-w-0 rounded-lg border border-brand-200 bg-brand-50 px-4 py-4 dark:border-brand-800 dark:bg-brand-950/40">
      <p className="text-xs font-semibold uppercase tracking-wider text-brand-800 dark:text-brand-200">{label}</p>
      <p className="mt-1 whitespace-pre-wrap font-mono text-xl font-semibold leading-snug text-surface-900 [overflow-wrap:anywhere] sm:text-2xl dark:text-white">{value}</p>
      {detail && <p className="mt-2 text-sm text-surface-700 dark:text-surface-300">{detail}</p>}
    </div>
  );
}
