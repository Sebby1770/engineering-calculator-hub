"use client";

import { useState } from "react";
import CalcInput from "@/components/ui/CalcInput";
import CalcSelect from "@/components/ui/CalcSelect";
import PlotChart from "@/components/ui/PlotChart";
import { formatHz, parseSeries, spectrum, synthesize, type Spectrum } from "@/lib/signals";

const DEMOS: Record<string, { label: string; sampleRate: number; count: number; tones: { frequency: number; amplitude: number }[] }> = {
  two: {
    label: "Two tones: 64 Hz and 256 Hz",
    sampleRate: 1024,
    count: 128,
    tones: [
      { frequency: 64, amplitude: 1 },
      { frequency: 256, amplitude: 2 },
    ],
  },
  harmonics: {
    label: "Fundamental with harmonics",
    sampleRate: 1024,
    count: 256,
    tones: [
      { frequency: 50, amplitude: 1 },
      { frequency: 150, amplitude: 0.33 },
      { frequency: 250, amplitude: 0.2 },
    ],
  },
  mains: {
    label: "Signal with 50 Hz mains hum",
    sampleRate: 2048,
    count: 512,
    tones: [
      { frequency: 400, amplitude: 1 },
      { frequency: 50, amplitude: 0.45 },
    ],
  },
};

export default function SpectrumAnalyzerCalc({ onResult }: { onResult: (r: string) => void }) {
  const [samples, setSamples] = useState(
    synthesize(DEMOS.two.tones, DEMOS.two.sampleRate, DEMOS.two.count)
      .map((value) => value.toFixed(4))
      .join(" "),
  );
  const [sampleRate, setSampleRate] = useState("1024");
  const [demo, setDemo] = useState("two");
  const [result, setResult] = useState<Spectrum | null>(null);
  const [error, setError] = useState("");

  const loadDemo = (key: string) => {
    setDemo(key);
    const preset = DEMOS[key];
    if (!preset) return;
    setSampleRate(String(preset.sampleRate));
    setSamples(
      synthesize(preset.tones, preset.sampleRate, preset.count)
        .map((value) => value.toFixed(4))
        .join(" "),
    );
    setResult(null);
    setError("");
  };

  const calculate = () => {
    setError("");
    try {
      const values = parseSeries(samples);
      const rate = Number(sampleRate);
      const computed = spectrum(values, rate);
      setResult(computed);
      const top = computed.peaks[0];
      onResult(top ? `Strongest component ${formatHz(top.frequency)} at ${top.magnitude.toPrecision(4)}` : "No peaks found");
    } catch (caught) {
      setResult(null);
      setError(caught instanceof Error ? caught.message : "Could not analyse those samples");
      onResult("");
    }
  };

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <CalcInput
          label="Sample rate"
          unit="Hz"
          value={sampleRate}
          onChange={setSampleRate}
          placeholder="e.g. 1024"
        />
        <CalcSelect
          label="Load an example"
          value={demo}
          onChange={loadDemo}
          options={Object.entries(DEMOS).map(([value, preset]) => ({ value, label: preset.label }))}
        />
      </div>

      <div className="mt-4">
        <label
          htmlFor="spectrum-samples"
          className="block text-sm font-medium text-surface-600 dark:text-surface-400 mb-1.5"
        >
          Samples (separated by spaces, commas, or newlines)
        </label>
        <textarea
          id="spectrum-samples"
          value={samples}
          onChange={(event) => setSamples(event.target.value)}
          rows={5}
          spellCheck={false}
          className="w-full rounded-lg border border-surface-300 dark:border-surface-700 bg-white dark:bg-surface-900 px-4 py-3 font-mono text-sm text-surface-900 dark:text-white outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-200 dark:focus:ring-brand-800 transition-all"
        />
      </div>

      <button
        onClick={calculate}
        className="mt-5 w-full sm:w-auto px-8 py-3 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-semibold transition-colors"
      >
        Analyse spectrum
      </button>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {result && (
        <div className="mt-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              ["Transform size", `${result.size} pts`],
              ["Bin width", formatHz(result.resolution)],
              ["Nyquist", formatHz(result.sampleRate / 2)],
              ["Peaks found", String(result.peaks.length)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-surface-200 dark:border-surface-700 bg-surface-50 dark:bg-surface-800/50 p-3">
                <div className="text-xs uppercase tracking-wide text-surface-500">{label}</div>
                <div className="font-mono text-base font-semibold text-surface-900 dark:text-white">{value}</div>
              </div>
            ))}
          </div>

          <PlotChart
            xLabel="Frequency (Hz)"
            yLabel="Amplitude"
            series={[{ label: "Magnitude", points: result.bins.map((bin) => ({ x: bin.frequency, y: bin.magnitude })), stems: true }]}
            caption={`Single-sided amplitude spectrum. A sinusoid of amplitude A reads A at its bin, so the peaks are directly comparable with the input.`}
          />

          {result.peaks.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Detected spectral peaks</caption>
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-surface-500">
                    <th scope="col" className="py-2 pr-4">Frequency</th>
                    <th scope="col" className="py-2 pr-4">Amplitude</th>
                    <th scope="col" className="py-2 pr-4">Relative</th>
                    <th scope="col" className="py-2">Phase</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {result.peaks.map((peak) => (
                    <tr key={peak.frequency} className="border-t border-surface-200 dark:border-surface-700">
                      <td className="py-2 pr-4 text-brand-600 dark:text-brand-400">{formatHz(peak.frequency)}</td>
                      <td className="py-2 pr-4">{peak.magnitude.toPrecision(4)}</td>
                      <td className="py-2 pr-4">{peak.db.toFixed(1)} dB</td>
                      <td className="py-2">{((peak.phase * 180) / Math.PI).toFixed(1)}°</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {result.size > 0 && (
            <p className="mt-3 text-sm text-surface-600 dark:text-surface-400">
              Bin width is sample rate ÷ transform size, so a tone that does not sit exactly on a bin
              spreads across neighbours. Feed a whole number of cycles to avoid that leakage.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
