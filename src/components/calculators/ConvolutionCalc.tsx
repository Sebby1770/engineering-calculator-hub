"use client";

import { useState } from "react";
import PlotChart from "@/components/ui/PlotChart";
import { convolve, crossCorrelate, parseSeries } from "@/lib/signals";

type Mode = "convolution" | "correlation";

export default function ConvolutionCalc({ onResult }: { onResult: (r: string) => void }) {
  const [signal, setSignal] = useState("1 2 3 4 3 2 1");
  const [kernel, setKernel] = useState("0.25 0.25 0.25 0.25");
  const [mode, setMode] = useState<Mode>("convolution");
  const [output, setOutput] = useState<{ lag: number; value: number }[] | null>(null);
  const [error, setError] = useState("");

  const calculate = () => {
    setError("");
    try {
      const a = parseSeries(signal);
      const b = parseSeries(kernel);
      if (a.length === 0 || b.length === 0) {
        throw new RangeError("Both sequences need at least one value");
      }
      const result =
        mode === "convolution"
          ? convolve(a, b).map((value, index) => ({ lag: index, value }))
          : crossCorrelate(a, b);
      setOutput(result);
      const best = result.reduce((x, y) => (Math.abs(y.value) > Math.abs(x.value) ? y : x));
      onResult(
        mode === "convolution"
          ? `${result.length} samples, peak ${best.value.toPrecision(4)} at n = ${best.lag}`
          : `Best match at lag ${best.lag}`,
      );
    } catch (caught) {
      setOutput(null);
      setError(caught instanceof Error ? caught.message : "Check the sequences");
      onResult("");
    }
  };

  const field = (label: string, value: string, onChange: (next: string) => void, id: string) => (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-surface-600 dark:text-surface-400 mb-1.5">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={3}
        spellCheck={false}
        className="w-full rounded-lg border border-surface-300 dark:border-surface-700 bg-white dark:bg-surface-900 px-4 py-3 font-mono text-sm text-surface-900 dark:text-white outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-200 dark:focus:ring-brand-800 transition-all"
      />
    </div>
  );

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {field("Input sequence x[n]", signal, setSignal, "conv-signal")}
        {field(mode === "convolution" ? "Impulse response h[n]" : "Pattern to find", kernel, setKernel, "conv-kernel")}
      </div>

      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-surface-600 dark:text-surface-400 mb-2">Operation</legend>
        <div className="flex flex-wrap gap-2">
          {(["convolution", "correlation"] as Mode[]).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setMode(option)}
              aria-pressed={mode === option}
              className={`px-4 py-2 rounded-lg border text-sm font-medium transition-colors ${
                mode === option
                  ? "border-brand-400 bg-brand-50 dark:bg-brand-950/40 text-brand-700 dark:text-brand-300"
                  : "border-surface-300 dark:border-surface-700 text-surface-600 dark:text-surface-400"
              }`}
            >
              {option === "convolution" ? "Convolution (x ∗ h)" : "Cross-correlation"}
            </button>
          ))}
        </div>
      </fieldset>

      <button
        onClick={calculate}
        className="mt-5 w-full sm:w-auto px-8 py-3 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-semibold transition-colors"
      >
        Compute
      </button>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {output && (
        <div className="mt-5">
          <div className="rounded-lg bg-surface-50 dark:bg-surface-800 border border-surface-200 dark:border-surface-700 p-4">
            <span className="text-sm text-surface-500 dark:text-surface-400">
              {mode === "convolution" ? "y[n] =" : "r[lag] ="}
            </span>
            <pre className="font-mono text-sm text-brand-600 dark:text-brand-400 mt-1 whitespace-pre-wrap break-words">
              {output.map((point) => Number(point.value.toPrecision(6))).join(", ")}
            </pre>
          </div>

          <PlotChart
            xLabel={mode === "convolution" ? "n" : "lag"}
            yLabel={mode === "convolution" ? "y[n]" : "r"}
            series={[{ label: "Output", points: output.map((point) => ({ x: point.lag, y: point.value })), stems: true }]}
            caption={
              mode === "convolution"
                ? "A convolution of an N-point signal with an M-point response is N + M − 1 points long: the output starts before the input ends and rings on afterwards."
                : "Cross-correlation peaks at the lag where the pattern best lines up with the signal."
            }
          />
        </div>
      )}
    </div>
  );
}
