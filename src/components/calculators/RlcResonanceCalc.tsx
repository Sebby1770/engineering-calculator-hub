"use client";

import { useState } from "react";
import CalcInput from "@/components/ui/CalcInput";
import PlotChart from "@/components/ui/PlotChart";
import { formatHz, logSweep, responseAt, seriesRlc, type RlcResult } from "@/lib/signals";

export default function RlcResonanceCalc({ onResult }: { onResult: (r: string) => void }) {
  const [resistance, setResistance] = useState("50");
  const [inductance, setInductance] = useState("0.1");
  const [capacitance, setCapacitance] = useState("100e-9");
  const [result, setResult] = useState<RlcResult | null>(null);
  const [error, setError] = useState("");

  const calculate = () => {
    setError("");
    try {
      const computed = seriesRlc(Number(resistance), Number(inductance), Number(capacitance));
      setResult(computed);
      onResult(`f₀ = ${formatHz(computed.resonance)}, Q = ${computed.q.toPrecision(4)}`);
    } catch (caught) {
      setResult(null);
      setError(caught instanceof Error ? caught.message : "Check the component values");
      onResult("");
    }
  };

  const sweep = result
    ? logSweep(result.resonance / 50, result.resonance * 50, 240).map((frequency) => ({
        x: frequency,
        y: responseAt("rlc-bandpass", frequency, result.resonance, result.q).db,
      }))
    : [];

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <CalcInput label="Resistance (R)" unit="Ω" value={resistance} onChange={setResistance} />
        <CalcInput label="Inductance (L)" unit="H" value={inductance} onChange={setInductance} placeholder="e.g. 0.1 for 100 mH" />
        <CalcInput label="Capacitance (C)" unit="F" value={capacitance} onChange={setCapacitance} placeholder="e.g. 100e-9" />
      </div>

      <button
        onClick={calculate}
        className="mt-5 w-full sm:w-auto px-8 py-3 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-semibold transition-colors"
      >
        Calculate resonance
      </button>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {result && (
        <div className="mt-5">
          <div className="rounded-lg bg-surface-50 dark:bg-surface-800 border border-surface-200 dark:border-surface-700 p-4">
            <span className="text-sm text-surface-500 dark:text-surface-400">Resonant frequency:</span>
            <div className="font-mono text-2xl font-bold text-brand-600 dark:text-brand-400">
              f₀ = {formatHz(result.resonance)}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              ["Q factor", result.q.toPrecision(4)],
              ["Bandwidth", formatHz(result.bandwidth)],
              ["Lower −3 dB", formatHz(result.lowerCutoff)],
              ["Upper −3 dB", formatHz(result.upperCutoff)],
              ["Z₀ = √(L/C)", `${result.characteristicImpedance.toPrecision(4)} Ω`],
              ["Damping ζ", result.damping.toPrecision(4)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-surface-200 dark:border-surface-700 bg-surface-50 dark:bg-surface-800/50 p-3">
                <div className="text-xs uppercase tracking-wide text-surface-500">{label}</div>
                <div className="font-mono text-sm font-semibold text-surface-900 dark:text-white">{value}</div>
              </div>
            ))}
          </div>

          <PlotChart
            xLabel="Frequency (Hz)"
            yLabel="Gain (dB)"
            logX
            yDomain={[-60, 5]}
            markers={[{ x: result.resonance, label: "f₀" }]}
            series={[{ label: "Band-pass response", points: sweep }]}
            caption="The half-power points are geometrically centred on f₀, not arithmetically: √(f₁·f₂) = f₀. At low Q the difference is large enough to matter."
          />

          <p className="mt-3 text-sm text-surface-600 dark:text-surface-400">
            {result.damping < 1
              ? `Damping ζ = ${result.damping.toPrecision(3)} is below 1, so this circuit is underdamped and will ring when stepped.`
              : `Damping ζ = ${result.damping.toPrecision(3)} is at or above 1, so the step response settles without ringing.`}
          </p>
        </div>
      )}
    </div>
  );
}
