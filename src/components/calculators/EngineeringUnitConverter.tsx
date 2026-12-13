'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import CalcInput from '@/components/ui/CalcInput';
import CalcResult from '@/components/ui/CalcResult';
import CalcSelect from '@/components/ui/CalcSelect';
import { convertUnits, defaultConversion, readConversion, unitGroups } from '@/lib/unitConversion';
import type { CalculatorCapture } from '@/lib/workspace';

export default function EngineeringUnitConverter({ onResult }: {
  onResult: (result: string | CalculatorCapture) => void;
}) {
  const [inputs, setInputs] = useState(() => defaultConversion());
  const errorId = useId();

  useEffect(() => {
    setInputs(readConversion(new URLSearchParams(window.location.search)));
  }, []);

  const { conversion, error } = useMemo(() => {
    if (!inputs.value.trim()) return { conversion: null, error: '' };
    try {
      return { conversion: convertUnits(inputs), error: '' };
    } catch (cause) {
      return { conversion: null, error: cause instanceof Error ? cause.message : 'Check the input value.' };
    }
  }, [inputs]);

  useEffect(() => {
    onResult(conversion?.evidence ?? '');
  }, [conversion, onResult]);

  const unitOptions = unitGroups[inputs.quantity].map((option) => ({
    value: option.symbol, label: `${option.name} (${option.symbol})`,
  }));

  function swap() {
    setInputs({ ...inputs, from: inputs.to, to: inputs.from, value: conversion ? String(conversion.result) : inputs.value });
  }

  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2">
        <CalcSelect label="Quantity" value={inputs.quantity}
          options={Object.keys(unitGroups).map((quantity) => ({ value: quantity, label: quantity }))}
          onChange={(quantity) => setInputs({ ...defaultConversion(quantity), value: inputs.value })} />
        <CalcInput label="Value" type="text" inputMode="decimal" maxLength={100}
          value={inputs.value} placeholder="Enter a value" autoComplete="off"
          aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
          onChange={(value) => setInputs({ ...inputs, value })} />
        <CalcSelect label="From unit" value={inputs.from} options={unitOptions}
          onChange={(from) => setInputs({ ...inputs, from })} />
        <CalcSelect label="To unit" value={inputs.to} options={unitOptions}
          onChange={(to) => setInputs({ ...inputs, to })} />
      </div>
      <button type="button" onClick={swap}
        className="mt-4 inline-flex items-center gap-2 rounded-lg border border-surface-300 bg-white px-4 py-2 text-sm font-semibold text-surface-700 hover:border-brand-500 focus-visible:outline-brand-500 dark:border-surface-700 dark:bg-surface-900 dark:text-surface-200">
        <span aria-hidden="true">⇄</span> Swap units
      </button>
      {error && <p id={errorId} role="status" className="mt-4 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {conversion && <CalcResult label="Converted value" value={`${conversion.display} ${inputs.to}`} detail={conversion.step} />}
      <a className="mt-4 inline-block text-xs text-brand-700 underline underline-offset-2 dark:text-brand-300"
        href="https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b8">
        NIST conversion factors
      </a>
    </div>
  );
}
