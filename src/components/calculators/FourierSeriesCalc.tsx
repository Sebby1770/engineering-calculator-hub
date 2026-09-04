"use client";

import { useState } from "react";
import CalcInput from "@/components/ui/CalcInput";
import CalcSelect from "@/components/ui/CalcSelect";
import PlotChart from "@/components/ui/PlotChart";
import { formatHz, fourierSeries, reconstruct, type FourierSeries, type Waveform } from "@/lib/signals";

const WAVEFORMS: { value: Waveform; label: string }[] = [
  { value: "square", label: "Square wave" },
  { value: "sawtooth", label: "Sawtooth" },
  { value: "triangle", label: "Triangle" },
  { value: "pulse", label: "Pulse train" },
];

export default function FourierSeriesCalc({ onResult }: { onResult: (r: string) => void }) {
  const [waveform, setWaveform] = useState<Waveform>("square");
  const [fundamental, setFundamental] = useState("50");
  const [amplitude, setAmplitude] = useState("1");
  const [count, setCount] = useState("15");
  const [duty, setDuty] = useState("0.25");
  const [series, setSeries] = useState<FourierSeries | null>(null);
  const [error, setError] = useState("");

  const calculate = () => {
    setError("");
    try {
      const result = fourierSeries(
        waveform,
        Number(fundamental),
        Number(amplitude),
        Math.trunc(Number(count)),
        Number(duty),
      );
      setSeries(result);
      onResult(`THD ${(result.thd * 100).toFixed(2)}% over ${result.harmonics.length} harmonics`);
    } catch (caught) {
      setSeries(null);
      setError(caught instanceof Error ? caught.message : "Check the inputs");
      onResult("");
    }
  };

  const wave = series ? reconstruct(series, 480) : [];
  const peak = wave.length ? Math.max(...wave.map((point) => point.value)) : 0;

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <CalcSelect label="Waveform" value={waveform} onChange={(value) => setWaveform(value as Waveform)} options={WAVEFORMS} />
        <CalcInput label="Fundamental" unit="Hz" value={fundamental} onChange={setFundamental} />
        <CalcInput label="Peak amplitude" value={amplitude} onChange={setAmplitude} />
        <CalcInput label="Harmonics to include" value={count} onChange={setCount} />
        {waveform === "pulse" && (
          <CalcInput label="Duty cycle (0–1)" value={duty} onChange={setDuty} step="0.05" />
        )}
      </div>

      <button
        onClick={calculate}
        className="mt-5 w-full sm:w-auto px-8 py-3 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-semibold transition-colors"
      >
        Expand series
      </button>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {series && (
        <div className="mt-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              ["Harmonics", String(series.harmonics.length)],
              ["THD", `${(series.thd * 100).toFixed(2)}%`],
              ["DC offset", series.dc.toPrecision(4)],
              ["Overshoot", `${((peak / Number(amplitude) - 1) * 100).toFixed(1)}%`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-surface-200 dark:border-surface-700 bg-surface-50 dark:bg-surface-800/50 p-3">
                <div className="text-xs uppercase tracking-wide text-surface-500">{label}</div>
                <div className="font-mono text-base font-semibold text-surface-900 dark:text-white">{value}</div>
              </div>
            ))}
          </div>

          <PlotChart
            xLabel="Harmonic frequency (Hz)"
            yLabel="Amplitude"
            series={[{ label: "Harmonic amplitude", points: series.harmonics.map((harmonic) => ({ x: harmonic.frequency, y: harmonic.amplitude })), stems: true }]}
          />

          <PlotChart
            xLabel="Time (one period, seconds)"
            yLabel="Amplitude"
            height={200}
            series={[{ label: "Partial sum", points: wave.map((point) => ({ x: point.t, y: point.value })), color: "#12a594" }]}
            caption={
              waveform === "square" || waveform === "pulse"
                ? "The ripple near each edge is the Gibbs phenomenon. Adding harmonics narrows it but never shrinks it below about 9% of the jump."
                : "Reconstruction from the harmonics listed above."
            }
          />

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Harmonic amplitudes</caption>
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-surface-500">
                  <th scope="col" className="py-2 pr-4">n</th>
                  <th scope="col" className="py-2 pr-4">Frequency</th>
                  <th scope="col" className="py-2 pr-4">Amplitude</th>
                  <th scope="col" className="py-2 pr-4">Relative</th>
                  <th scope="col" className="py-2">Phase</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {series.harmonics.slice(0, 20).map((harmonic) => (
                  <tr key={harmonic.n} className="border-t border-surface-200 dark:border-surface-700">
                    <td className="py-2 pr-4 text-brand-600 dark:text-brand-400">{harmonic.n}</td>
                    <td className="py-2 pr-4">{formatHz(harmonic.frequency)}</td>
                    <td className="py-2 pr-4">{harmonic.amplitude.toPrecision(4)}</td>
                    <td className="py-2 pr-4">
                      {((harmonic.amplitude / series.harmonics[0].amplitude) * 100).toFixed(1)}%
                    </td>
                    <td className="py-2">{harmonic.phase === 0 ? "0°" : "180°"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
