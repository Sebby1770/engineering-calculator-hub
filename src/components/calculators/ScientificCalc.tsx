'use client';

import { useState } from 'react';
import { appendKeypadEntry, calculateKeypad, formatKeypadResult } from '@/lib/scientificKeypad';

export default function ScientificCalc({ onResult }: { onResult: (r: string) => void }) {
  const [display, setDisplay] = useState('0');
  const [expression, setExpression] = useState('');
  const [angleMode, setAngleMode] = useState<'deg' | 'rad'>('deg');
  const [error, setError] = useState('');

  const append = (value: string) => {
    const next = appendKeypadEntry(error ? '0' : display, value, Boolean(expression));
    setDisplay(next);
    setError('');
    setExpression('');
    onResult('');
  };

  const clear = () => {
    setDisplay('0');
    setExpression('');
    setError('');
    onResult('');
  };

  const calculate = (operation: string) => {
    try {
      const result = calculateKeypad(display, operation, angleMode);
      setExpression(operation === '=' ? display : `${operation}(${display})`);
      setDisplay(String(result));
      setError('');
      onResult(formatKeypadResult(result));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Check the expression.');
      setExpression(display);
      onResult('');
    }
  };

  let visibleDisplay = display;
  if (error) visibleDisplay = 'Error';
  else if (expression) visibleDisplay = formatKeypadResult(Number(display));

  const btnClass = "flex items-center justify-center rounded-lg font-mono text-sm h-12 transition-colors active:scale-95";
  const numBtn = `${btnClass} bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 text-surface-900 dark:text-white hover:bg-surface-50 dark:hover:bg-surface-700`;
  const opBtn = `${btnClass} bg-brand-50 dark:bg-brand-950/30 border border-brand-200 dark:border-brand-800 text-brand-700 dark:text-brand-300 hover:bg-brand-100 dark:hover:bg-brand-900/40`;
  const fnBtn = `${btnClass} bg-surface-100 dark:bg-surface-800 border border-surface-200 dark:border-surface-700 text-surface-700 dark:text-surface-300 hover:bg-surface-200 dark:hover:bg-surface-700 text-xs`;

  return (
    <div className="max-w-md mx-auto">
      {/* Display */}
      <div className="mb-4 p-4 rounded-lg bg-surface-900 dark:bg-black text-right">
        {expression && <div className="mb-1 break-words font-mono text-sm text-surface-300">{expression}</div>}
        <div className="break-words font-mono text-3xl text-white" role="status">{visibleDisplay}</div>
      </div>

      {error && <p role="alert" className="mb-3 text-sm text-red-700 dark:text-red-300">{error}</p>}

      {/* Angle mode */}
      <div className="flex gap-2 mb-3">
        <button
          onClick={() => setAngleMode('deg')}
          aria-pressed={angleMode === 'deg'}
          className={`px-3 py-1 text-xs rounded-md font-semibold transition-colors ${angleMode === 'deg' ? 'bg-brand-600 text-white' : 'bg-surface-200 dark:bg-surface-800 text-surface-600 dark:text-surface-400'}`}
        >DEG</button>
        <button
          onClick={() => setAngleMode('rad')}
          aria-pressed={angleMode === 'rad'}
          className={`px-3 py-1 text-xs rounded-md font-semibold transition-colors ${angleMode === 'rad' ? 'bg-brand-600 text-white' : 'bg-surface-200 dark:bg-surface-800 text-surface-600 dark:text-surface-400'}`}
        >RAD</button>
      </div>

      {/* Scientific functions */}
      <div className="grid grid-cols-5 gap-1.5 mb-2">
        {['sin', 'cos', 'tan', 'log', 'ln'].map((fn) => (
          <button key={fn} onClick={() => calculate(fn)} className={fnBtn}>{fn}</button>
        ))}
        {['asin', 'acos', 'atan', 'sqrt', 'x2'].map((fn) => (
          <button key={fn} onClick={() => calculate(fn)} className={fnBtn}>
            {fn === 'sqrt' ? '√' : fn === 'x2' ? 'x²' : fn}
          </button>
        ))}
        <button onClick={() => calculate('1/x')} className={fnBtn}>1/x</button>
        <button onClick={() => calculate('fact')} className={fnBtn}>n!</button>
        <button onClick={() => append('π')} className={fnBtn}>π</button>
        <button onClick={() => append('ℯ')} className={fnBtn}>e</button>
        <button onClick={() => append('(')} className={fnBtn}>(</button>
      </div>

      {/* Main keypad */}
      <div className="grid grid-cols-4 gap-1.5">
        <button onClick={clear} className={`${btnClass} bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-100 col-span-2`}>Clear</button>
        <button onClick={() => append(')')} className={opBtn}>)</button>
        <button onClick={() => append('÷')} className={opBtn}>÷</button>

        {['7', '8', '9'].map((n) => <button key={n} onClick={() => append(n)} className={numBtn}>{n}</button>)}
        <button onClick={() => append('×')} className={opBtn}>×</button>

        {['4', '5', '6'].map((n) => <button key={n} onClick={() => append(n)} className={numBtn}>{n}</button>)}
        <button onClick={() => append('-')} className={opBtn}>−</button>

        {['1', '2', '3'].map((n) => <button key={n} onClick={() => append(n)} className={numBtn}>{n}</button>)}
        <button onClick={() => append('+')} className={opBtn}>+</button>

        <button onClick={() => append('0')} className={`${numBtn} col-span-2`}>0</button>
        <button onClick={() => append('.')} className={numBtn}>.</button>
        <button onClick={() => calculate('=')} className={`${btnClass} bg-brand-600 text-white font-bold hover:bg-brand-700`}>=</button>
      </div>
    </div>
  );
}
