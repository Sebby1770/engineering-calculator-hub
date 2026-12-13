'use client';

import { useId, type InputHTMLAttributes } from 'react';

interface CalcInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  label: string;
  unit?: string;
  value: string;
  onChange: (value: string) => void;
  highlight?: boolean;
}

export default function CalcInput({
  label,
  unit,
  value,
  onChange,
  highlight = false,
  type = 'number',
  inputMode,
  id,
  className = '',
  'aria-describedby': describedBy,
  ...rest
}: CalcInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const unitId = unit ? `${inputId}-unit` : undefined;

  return (
    <div className="min-w-0">
      <label htmlFor={inputId} className="mb-1.5 block text-sm font-semibold text-surface-700 dark:text-surface-300">{label}</label>
      <div className={`flex min-w-0 items-stretch rounded-md border focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-200 dark:focus-within:ring-brand-800 ${
        highlight
          ? 'border-brand-400 bg-brand-50 text-brand-800 dark:bg-brand-950/30 dark:text-brand-200'
          : 'border-surface-300 bg-white text-surface-900 dark:border-surface-600 dark:bg-surface-900 dark:text-white'
      }`}>
        <input
          {...rest}
          type={type}
          id={inputId}
          inputMode={inputMode ?? (type === 'number' ? 'decimal' : undefined)}
          aria-describedby={[describedBy, unitId].filter(Boolean).join(' ') || undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={`w-full min-w-0 flex-1 rounded-md bg-transparent px-3 py-2.5 font-mono text-base outline-none ${className}`}
        />
        {unit && (
          <span id={unitId} className="flex items-center border-l border-surface-200 px-2.5 font-mono text-xs font-medium text-surface-600 dark:border-surface-700 dark:text-surface-300">
            {unit}
          </span>
        )}
      </div>
    </div>
  );
}
