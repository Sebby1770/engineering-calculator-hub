"use client";

import { useState, type FormEvent } from "react";
import CalcInput from "@/components/ui/CalcInput";
import CalcSelect from "@/components/ui/CalcSelect";
import CalcResult from "@/components/ui/CalcResult";
import WorkSteps from "@/components/ui/WorkSteps";
import { ohmsLawWithSteps, type SmartEvaluation } from "@/lib/smartMath";

export default function OhmsLawCalc({ onResult }: { onResult: (r: string) => void }) {
  const [solveFor, setSolveFor] = useState("voltage");
  const [voltage, setVoltage] = useState("");
  const [current, setCurrent] = useState("");
  const [resistance, setResistance] = useState("");
  const [result, setResult] = useState<SmartEvaluation | null>(null);
  const [error, setError] = useState(false);

  const clearResult = () => {
    if (result) onResult("");
    setResult(null);
    setError(false);
  };

  const calculate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const v = voltage.trim() ? parseFloat(voltage) : undefined;
    const i = current.trim() ? parseFloat(current) : undefined;
    const r = resistance.trim() ? parseFloat(resistance) : undefined;

    const evaluation = ohmsLawWithSteps(
      solveFor as "voltage" | "current" | "resistance",
      v,
      i,
      r,
    );

    setResult(evaluation);
    setError(!evaluation);
    onResult(evaluation?.result ?? "");
  };

  return (
    <form onSubmit={calculate} onChange={clearResult} noValidate>
      <CalcSelect
        label="Solve for"
        value={solveFor}
        onChange={setSolveFor}
        options={[
          { value: "voltage", label: "Voltage (V)" },
          { value: "current", label: "Current (I)" },
          { value: "resistance", label: "Resistance (R)" },
        ]}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
        {solveFor !== "voltage" && (
          <CalcInput label="Voltage (V)" unit="V" step="any" value={voltage} onChange={setVoltage} />
        )}
        {solveFor !== "current" && (
          <CalcInput label="Current (I)" unit="A" step="any" value={current} onChange={setCurrent} />
        )}
        {solveFor !== "resistance" && (
          <CalcInput label="Resistance (R)" unit="Ω" step="any" value={resistance} onChange={setResistance} />
        )}
      </div>
      <button
        type="submit"
        className="mt-5 w-full sm:w-auto px-8 py-3 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-semibold transition-colors"
      >
        Calculate
      </button>
      {error && (
        <p role="alert" className="mt-4 text-sm font-medium text-red-700 dark:text-red-300">
          Enter both known values. The divisor must be nonzero when solving for current or resistance.
        </p>
      )}
      {result && (
        <>
          <CalcResult value={result.result} />
          <WorkSteps steps={result.steps} />
        </>
      )}
    </form>
  );
}