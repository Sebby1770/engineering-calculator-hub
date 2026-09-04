"use client";

import { useState } from "react";
import CalcInput from "@/components/ui/CalcInput";
import CalcSelect from "@/components/ui/CalcSelect";
import PlotChart from "@/components/ui/PlotChart";
import { formatHz, logSweep, responseAt, type ResponseKind, type ResponsePoint } from "@/lib/signals";

const KINDS: { value: ResponseKind; label: string }[] = [
  { value: "rc-lowpass", label: "First-order low-pass (RC)" },
  { value: "rc-highpass", label: "First-order high-pass (CR)" },
  { value: "rlc-bandpass", label: "Second-order band-pass (series RLC)" },
  { value: "rlc-bandstop", label: "Second-order band-stop (notch)" },
];

export default function BodePlotCalc({ onResult }: { onResult: (r: string) => void }) {
  const [kind, setKind] = useState<ResponseKind>("rc-lowpass");
  const [corner, setCorner] = useState("1000");
  const [q, setQ] = useState("5");
  const [probe, setProbe] = useState("");
  const [points, setPoints] = useState<ResponsePoint[] | null>(null);
  const [probed, setProbed] = useState<ResponsePoint | null>(null);
  const [error, setError] = useState("");

  const secondOrder = kind === "rlc-bandpass" || kind === "rlc-bandstop";

  const calculate = () => {
    setError("");
    const cornerHz = Number(corner);
    const quality = secondOrder ? Number(q) : Math.SQRT1_2;
    if (!Number.isFinite(cornerHz) || cornerHz <= 0) {
      setError("Corner frequency must be a positive number");
      setPoints(null);
      onResult("");
      return;
    }
    if (secondOrder && (!Number.isFinite(quality) || quality <= 0)) {
      setError("Q must be a positive number");
      setPoints(null);
      onResult("");
      return;
    }
    const sweep = logSweep(cornerHz / 100, cornerHz * 100, 260).map((frequency) =>
      responseAt(kind, frequency, cornerHz, quality),
    );
    setPoints(sweep);

    const probeHz = Number(probe);
    const at = probe.trim() !== "" && Number.isFinite(probeHz) && probeHz > 0
      ? responseAt(kind, probeHz, cornerHz, quality)
      : responseAt(kind, cornerHz, cornerHz, quality);
    setProbed(at);
    onResult(`${at.db.toFixed(2)} dB at ${formatHz(at.frequency)}`);
  };

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <CalcSelect label="Network" value={kind} onChange={(value) => setKind(value as ResponseKind)} options={KINDS} />
        <CalcInput
          label={secondOrder ? "Resonant frequency" : "Corner frequency"}
          unit="Hz"
          value={corner}
          onChange={setCorner}
        />
        {secondOrder && <CalcInput label="Quality factor Q" value={q} onChange={setQ} />}
        <CalcInput
          label="Evaluate at (optional)"
          unit="Hz"
          value={probe}
          onChange={setProbe}
          placeholder="defaults to the corner"
        />
      </div>

      <button
        onClick={calculate}
        className="mt-5 w-full sm:w-auto px-8 py-3 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-semibold transition-colors"
      >
        Plot response
      </button>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {points && probed && (
        <div className="mt-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              ["At", formatHz(probed.frequency)],
              ["Gain", `${probed.db.toFixed(2)} dB`],
              ["Linear", probed.magnitude.toPrecision(4)],
              ["Phase", `${probed.phase.toFixed(1)}°`],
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
            yDomain={[-60, 5]}
            markers={[{ x: Number(corner), label: secondOrder ? "f₀" : "f_c" }]}
            series={[{ label: "Magnitude", points: points.map((point) => ({ x: point.frequency, y: point.db })) }]}
          />

          <PlotChart
            xLabel="Frequency (Hz)"
            yLabel="Phase (degrees)"
            logX
            height={200}
            markers={[{ x: Number(corner), label: secondOrder ? "f₀" : "f_c" }]}
            series={[{ label: "Phase", points: points.map((point) => ({ x: point.frequency, y: point.phase })), color: "#e0742a" }]}
            caption="Magnitude and phase share the corner frequency: a first-order network is always -3.01 dB and 45° away from its asymptote there."
          />
        </div>
      )}
    </div>
  );
}
