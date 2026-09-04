"use client";

import { useState } from "react";
import CalcInput from "@/components/ui/CalcInput";
import { aliasAnalysis, formatHz, type AliasResult } from "@/lib/signals";

export default function NyquistSamplingCalc({ onResult }: { onResult: (r: string) => void }) {
  const [signal, setSignal] = useState("");
  const [rate, setRate] = useState("");
  const [result, setResult] = useState<AliasResult | null>(null);
  const [error, setError] = useState("");

  const calculate = () => {
    setError("");
    try {
      const analysis = aliasAnalysis(Number(signal), Number(rate));
      setResult(analysis);
      onResult(
        analysis.aliased
          ? `Aliased: appears as ${formatHz(analysis.apparent)}`
          : `Sampled correctly at ${formatHz(analysis.apparent)}`,
      );
    } catch (caught) {
      setResult(null);
      setError(caught instanceof Error ? caught.message : "Check the inputs");
      onResult("");
    }
  };

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <CalcInput label="Signal frequency" unit="Hz" value={signal} onChange={setSignal} placeholder="e.g. 25000" />
        <CalcInput label="Sample rate" unit="Hz" value={rate} onChange={setRate} placeholder="e.g. 44100" />
      </div>

      <button
        onClick={calculate}
        className="mt-5 w-full sm:w-auto px-8 py-3 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-semibold transition-colors"
      >
        Check sampling
      </button>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {result && (
        <div className="mt-4 space-y-4">
          <div
            className={`rounded-lg border p-4 ${
              result.aliased
                ? "border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30"
                : "border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30"
            }`}
          >
            <p className="font-semibold text-surface-900 dark:text-white">
              {result.aliased
                ? `Aliased. This tone will be recorded as ${formatHz(result.apparent)}.`
                : result.atNyquist
                  ? "Exactly at Nyquist. Sampling here is ambiguous: amplitude depends on phase."
                  : "Sampled correctly. This tone is below Nyquist."}
            </p>
            <p className="mt-1 text-sm text-surface-700 dark:text-surface-300">
              {result.aliased
                ? `Anything above ${formatHz(result.nyquist)} folds back into the band. Filter it out before the converter, because no amount of processing afterwards can separate ${formatHz(result.apparent)} of real signal from this alias.`
                : `Nyquist is ${formatHz(result.nyquist)}, so there is headroom above this tone.`}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              ["Nyquist limit", formatHz(result.nyquist)],
              ["Appears as", formatHz(result.apparent)],
              ["Minimum rate", formatHz(result.minimumSampleRate)],
              ["Status", result.aliased ? "Aliased" : "Clean"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-surface-200 dark:border-surface-700 bg-surface-50 dark:bg-surface-800/50 p-3">
                <div className="text-xs uppercase tracking-wide text-surface-500">{label}</div>
                <div className="font-mono text-base font-semibold text-surface-900 dark:text-white">{value}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
