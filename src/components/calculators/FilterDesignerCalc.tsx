"use client";

import { useState } from "react";
import CalcInput from "@/components/ui/CalcInput";
import CalcSelect from "@/components/ui/CalcSelect";
import PlotChart from "@/components/ui/PlotChart";
import {
  butterworthMagnitude,
  designFilter,
  formatHz,
  logSweep,
  toDb,
  type FilterDesign,
  type FilterFamily,
  type FilterKind,
} from "@/lib/signals";

export default function FilterDesignerCalc({ onResult }: { onResult: (r: string) => void }) {
  const [family, setFamily] = useState<FilterFamily>("butterworth");
  const [kind, setKind] = useState<FilterKind>("lowpass");
  const [passband, setPassband] = useState("1000");
  const [stopband, setStopband] = useState("5000");
  const [ripple, setRipple] = useState("1");
  const [attenuation, setAttenuation] = useState("40");
  const [result, setResult] = useState<FilterDesign | null>(null);
  const [error, setError] = useState("");

  const calculate = () => {
    setError("");
    try {
      const design = designFilter(
        family,
        kind,
        Number(passband),
        Number(stopband),
        Number(ripple),
        Number(attenuation),
      );
      setResult(design);
      onResult(`Order ${design.order} ${design.family === "butterworth" ? "Butterworth" : "Chebyshev I"}`);
    } catch (caught) {
      setResult(null);
      setError(caught instanceof Error ? caught.message : "Check the specification");
      onResult("");
    }
  };

  const sweep = result
    ? logSweep(result.cutoff / 100, result.cutoff * 100, 220).map((frequency) => ({
        x: frequency,
        y: toDb(
          kind === "lowpass"
            ? butterworthMagnitude(frequency, result.cutoff, result.order)
            : butterworthMagnitude(result.cutoff, frequency, result.order),
        ),
      }))
    : [];

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <CalcSelect
          label="Family"
          value={family}
          onChange={(value) => setFamily(value as FilterFamily)}
          options={[
            { value: "butterworth", label: "Butterworth (maximally flat)" },
            { value: "chebyshev1", label: "Chebyshev type I (steeper, ripples)" },
          ]}
        />
        <CalcSelect
          label="Response"
          value={kind}
          onChange={(value) => setKind(value as FilterKind)}
          options={[
            { value: "lowpass", label: "Low-pass" },
            { value: "highpass", label: "High-pass" },
          ]}
        />
        <CalcInput label="Passband edge" unit="Hz" value={passband} onChange={setPassband} />
        <CalcInput label="Stopband edge" unit="Hz" value={stopband} onChange={setStopband} />
        <CalcInput label="Passband ripple" unit="dB" value={ripple} onChange={setRipple} />
        <CalcInput label="Stopband attenuation" unit="dB" value={attenuation} onChange={setAttenuation} />
      </div>

      <button
        onClick={calculate}
        className="mt-5 w-full sm:w-auto px-8 py-3 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-semibold transition-colors"
      >
        Design filter
      </button>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {result && (
        <div className="mt-5">
          <div className="rounded-lg bg-surface-50 dark:bg-surface-800 border border-surface-200 dark:border-surface-700 p-4">
            <span className="text-sm text-surface-500 dark:text-surface-400">Required order:</span>
            <div className="font-mono text-2xl font-bold text-brand-600 dark:text-brand-400">
              n = {result.order}
            </div>
            <p className="mt-1 text-sm text-surface-600 dark:text-surface-400">
              The specification needs n = {result.exactOrder.toFixed(3)}, rounded up to {result.order}.
              That order delivers {result.achievedStopbandDb.toFixed(1)} dB at the stopband edge, against
              the {result.stopbandAttenuationDb} dB you asked for.
            </p>
          </div>

          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              ["Roll-off", `${result.rolloffDbPerDecade} dB/decade`],
              ["Per octave", `${result.rolloffDbPerOctave} dB/octave`],
              ["Corner", formatHz(result.cutoff)],
              ["Poles", String(result.poles.length)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-surface-200 dark:border-surface-700 bg-surface-50 dark:bg-surface-800/50 p-3">
                <div className="text-xs uppercase tracking-wide text-surface-500">{label}</div>
                <div className="font-mono text-base font-semibold text-surface-900 dark:text-white">{value}</div>
              </div>
            ))}
          </div>

          <PlotChart
            xLabel="Frequency (Hz)"
            yLabel="Gain (dB)"
            logX
            yDomain={[-80, 5]}
            markers={[{ x: result.cutoff, label: "corner" }]}
            series={[{ label: "Magnitude", points: sweep }]}
            caption={
              result.family === "chebyshev1"
                ? "Magnitude of the equivalent maximally flat response. A Chebyshev filter of this order is steeper still, at the cost of ripple in the passband."
                : "Butterworth magnitude response. Gain is -3.01 dB at the corner regardless of order."
            }
          />

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Pole locations</caption>
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-surface-500">
                  <th scope="col" className="py-2 pr-4">Pole</th>
                  <th scope="col" className="py-2 pr-4">Real (rad/s)</th>
                  <th scope="col" className="py-2">Imaginary (rad/s)</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {result.poles.map((pole, index) => (
                  <tr key={`${pole.re}-${pole.im}`} className="border-t border-surface-200 dark:border-surface-700">
                    <td className="py-2 pr-4 text-brand-600 dark:text-brand-400">s{index + 1}</td>
                    <td className="py-2 pr-4">{pole.re.toPrecision(5)}</td>
                    <td className="py-2">{pole.im >= 0 ? "+" : ""}{pole.im.toPrecision(5)}j</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-sm text-surface-600 dark:text-surface-400">
            Every pole sits in the left half-plane, which is what makes the filter stable. Butterworth
            poles lie on a circle of radius ω<sub>c</sub>; Chebyshev poles lie on an ellipse.
          </p>
        </div>
      )}
    </div>
  );
}
