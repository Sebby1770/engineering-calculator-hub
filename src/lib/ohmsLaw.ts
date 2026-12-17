type UnknownQuantity = 'voltage' | 'current' | 'resistance';

// Keep the unrounded value alongside the ten-significant-digit worked result.
export function evaluateOhmsLaw(solveFor: UnknownQuantity, v?: number, i?: number, r?: number) {
  const left = solveFor === 'voltage' ? i : v;
  const right = solveFor === 'resistance' ? i : r;
  if (left === undefined || right === undefined || !Number.isFinite(left) || !Number.isFinite(right)) return null;
  if (solveFor !== 'voltage' && right === 0) return null;

  const [symbol, formula, unit] = {
    voltage: ['V', 'V = I × R', 'V'],
    current: ['I', 'I = V / R', 'A'],
    resistance: ['R', 'R = V / I', 'Ω'],
  }[solveFor];
  const multiply = solveFor === 'voltage';
  const numericValue = multiply ? left * right : left / right;
  if (!Number.isFinite(numericValue)) return null;
  const result = `${numericValue.toPrecision(10)} ${unit}`;
  const steps = [
    { label: "Ohm's law", value: 'V = I × R' },
    { label: 'Rearrange', value: formula },
    { label: 'Substitute', value: `${symbol} = ${left} ${multiply ? '×' : '/'} ${right}` },
    { label: 'Result', value: result },
  ];
  return { numericValue, evaluation: { result, kind: "Ohm's law", steps } };
}

export function ohmsLawWithSteps(solveFor: UnknownQuantity, voltage?: number, current?: number, resistance?: number) {
  return evaluateOhmsLaw(solveFor, voltage, current, resistance)?.evaluation ?? null;
}
