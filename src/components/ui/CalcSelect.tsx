'use client';

import { useId, type SelectHTMLAttributes } from 'react';

interface CalcSelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'value'> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}

export default function CalcSelect({ label, value, onChange, options, id, className = '', ...rest }: CalcSelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  return (
    <div className="min-w-0">
      <label htmlFor={selectId} className="mb-1.5 block text-sm font-semibold text-surface-700 dark:text-surface-300">{label}</label>
      <div className="relative">
        <select
          {...rest}
          id={selectId}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={`w-full min-w-0 appearance-none rounded-md border border-surface-300 bg-white py-2.5 pl-3 pr-9 text-base text-surface-900 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200 dark:border-surface-600 dark:bg-surface-900 dark:text-white dark:focus:ring-brand-800 ${className}`}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <svg aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-600 dark:text-surface-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </div>
    </div>
  );
}
