import { evaluateOhmsLaw } from '../lib/ohmsLaw.ts';
import type { EngineeringToolDefinition, EngineeringToolField } from './professionalCalculators.ts';
import {
  analyzeVoltageDivider,
  designVoltageDivider,
  formatEngineering,
  numericOutput,
  type EngineeringResult,
} from '../lib/engineeringCalculations.ts';

const version = { equationVersion: '1.0.0', ruleVersion: '1.0.0' };
const voltage = { id: 'voltage', label: 'Voltage', unit: 'V', quantityKind: 'voltage', defaultValue: 12 };
const current = { id: 'current', label: 'Current', unit: 'A', quantityKind: 'current', defaultValue: 0.5 };
const resistance = { id: 'resistance', label: 'Resistance', unit: 'Ω', quantityKind: 'resistance', defaultValue: 24 };

function requirePositive(value: number, name: string) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be greater than zero.`);
}

const ohmsLaw: EngineeringToolDefinition = {
  ...version, slug: 'ohms-law-calculator', inputLayout: 'basic',
  fields: [
    {
      id: 'solveFor', label: 'Solve for', quantityKind: 'mode', defaultValue: 0,
      options: [
        { value: 0, label: 'Voltage (V)', alias: 'voltage' },
        { value: 1, label: 'Current (I)', alias: 'current' },
        { value: 2, label: 'Resistance (R)', alias: 'resistance' },
      ],
    },
    { ...voltage, label: 'Voltage (V)', activeWhen: (v) => Number(v.solveFor) !== 0 },
    { ...current, label: 'Current (I)', activeWhen: (v) => Number(v.solveFor) !== 1 },
    { ...resistance, label: 'Resistance (R)', activeWhen: (v) => Number(v.solveFor) !== 2 },
  ],
  calculate: ({ solveFor, voltage: v, current: i, resistance: r }) => {
    if (![0, 1, 2].includes(solveFor)) throw new Error('Choose voltage, current or resistance.');
    if ((solveFor === 1 && r === 0) || (solveFor === 2 && i === 0)) {
      throw new Error('The divisor must be nonzero when solving for current or resistance.');
    }
    const field = [voltage, current, resistance][solveFor];
    const solution = evaluateOhmsLaw((['voltage', 'current', 'resistance'] as const)[solveFor], v, i, r);
    if (!solution) throw new Error('Enter both known values within the supported numeric range.');
    const result = numericOutput(field.id, field.quantityKind, field.label, solution.numericValue, field.unit, true);
    return {
      summary: `${field.label} = ${result.value} ${field.unit}`,
      outputs: [result],
      steps: solution.evaluation.steps,
    };
  },
};

const power: EngineeringToolDefinition = {
  ...version, slug: 'power-calculator', inputLayout: 'basic',
  fields: [
    {
      id: 'mode', label: 'Formula', quantityKind: 'mode', defaultValue: 0,
      options: [
        { value: 0, label: 'P = V × I', alias: 'vi' },
        { value: 1, label: 'P = I² × R', alias: 'ir' },
        { value: 2, label: 'P = V² / R', alias: 'vr' },
        { value: 3, label: 'P = τ × ω', alias: 'torque' },
      ],
    },
    { ...voltage, activeWhen: (v) => [0, 2].includes(Number(v.mode)) },
    { ...current, activeWhen: (v) => [0, 1].includes(Number(v.mode)) },
    { ...resistance, activeWhen: (v) => [1, 2].includes(Number(v.mode)) },
    { id: 'torque', label: 'Torque', unit: 'N·m', quantityKind: 'torque', defaultValue: 12, activeWhen: (v) => Number(v.mode) === 3 },
    { id: 'omega', label: 'Angular velocity', unit: 'rad/s', quantityKind: 'angularVelocity', defaultValue: 100, activeWhen: (v) => Number(v.mode) === 3 },
  ],
  calculate: ({ mode, voltage: v, current: i, resistance: r, torque, omega }) => {
    if (mode === 2 && r === 0) throw new Error('Resistance must be nonzero when dividing by R.');
    if (mode === 2 && !Number.isFinite(r)) throw new Error('Enter a finite resistance.');
    let watts: number;
    let expression: string;
    switch (mode) {
      case 0: watts = v * i; expression = `V × I = ${v} × ${i}`; break;
      case 1: watts = i ** 2 * r; expression = `I² × R = (${i})² × ${r}`; break;
      case 2: watts = v ** 2 / r; expression = `V² / R = (${v})² / ${r}`; break;
      case 3: watts = torque * omega; expression = `τ × ω = ${torque} × ${omega}`; break;
      default: throw new Error('Choose a power formula.');
    }
    const summary = `P = ${formatEngineering(watts)} W (${formatEngineering(watts / 1000)} kW)`;
    return {
      summary,
      outputs: [
        numericOutput('power', 'power', 'Power', watts, 'W', true),
        numericOutput('powerKw', 'power', 'Power in kilowatts', watts / 1000, 'kW'),
      ],
      steps: [
        { label: 'Substitute', value: `P = ${expression}` },
        { label: 'Convert watts to kilowatts', value: summary },
      ],
    };
  },
};

const rcTime: EngineeringToolDefinition = {
  ...version, slug: 'rc-time-constant-calculator', inputLayout: 'basic',
  fields: [
    { ...resistance, label: 'Resistance (R)', defaultValue: 10000, min: 0 },
    { id: 'capacitance', label: 'Capacitance (C)', quantityKind: 'capacitance', unit: 'F', defaultValue: 0.0001,
      min: 0, help: 'For 100 µF enter 0.0001 or 1e-4.' },
  ],
  calculate: ({ resistance: r, capacitance: c }) => {
    requirePositive(r, 'Resistance');
    requirePositive(c, 'Capacitance');
    const tau = r * c;
    const cutoff = (1 / (2 * Math.PI)) / tau;
    return {
      summary: `τ = ${formatEngineering(tau)} s, cutoff = ${formatEngineering(cutoff)} Hz`,
      outputs: [
        numericOutput('timeConstant', 'time', 'Time constant · 1τ (63.2%)', tau, 's', true),
        numericOutput('threeTau', 'time', '3τ (95.0%)', 3 * tau, 's'),
        numericOutput('fiveTau', 'time', '5τ (99.3%)', 5 * tau, 's'),
        numericOutput('cutoff', 'frequency', 'Cutoff frequency', cutoff, 'Hz'),
      ],
      steps: [
        { label: 'Time constant', value: `τ = R × C = ${r} × ${c} = ${formatEngineering(tau)} s` },
        { label: 'Charging from zero', value: 'Fraction charged = 1 − exp(−t/τ). After 5τ about 0.7% of the step remains.' },
        { label: 'Cutoff frequency', value: `1 / (2π × τ) = ${formatEngineering(cutoff)} Hz` },
      ],
    };
  },
};

function resistorNetwork(parallel: boolean): EngineeringToolDefinition {
  const resistors: EngineeringToolField[] = Array.from({ length: 10 }, (_, index) => ({
    id: `r${index + 1}`, label: `R${index + 1}`, unit: 'Ω', quantityKind: 'resistance',
    defaultValue: index === 1 ? 200 : 100, min: 0, activeWhen: (v) => index < Number(v.count),
  }));
  return {
    ...version, slug: parallel ? 'parallel-resistor-calculator' : 'series-resistor-calculator',
    inputLayout: 'resistors',
    fields: [
      { id: 'count', label: 'Resistor count', quantityKind: 'count', defaultValue: 2, min: 2, max: 10, step: 1 },
      ...resistors,
    ],
    calculate: (values) => {
      const { count } = values;
      if (!Number.isInteger(count) || count < 2 || count > 10) throw new Error('Use 2 to 10 resistors.');
      const parts = resistors.slice(0, count).map(({ id, label }) => {
        requirePositive(values[id], label);
        return values[id];
      });
      // Normalise by the smallest branch so the reciprocal sum cannot overflow.
      const smallest = Math.min(...parts);
      const total = parallel
        ? smallest / parts.reduce((sum, r) => sum + smallest / r, 0)
        : parts.reduce((sum, r) => sum + r, 0);
      requirePositive(total, 'Equivalent resistance');
      const terms = parts.map((r) => parallel ? `1/${r}` : String(r)).join(' + ');
      const summary = `Equivalent resistance = ${formatEngineering(total)} Ω`;
      return {
        summary, outputs: [numericOutput('equivalentResistance', 'resistance', 'Equivalent resistance', total, 'Ω', true)],
        steps: [
          { label: parallel ? 'Add conductances' : 'Add resistances', value: `${parallel ? '1/R' : 'R'} = ${terms}` },
          { label: parallel ? 'Take the reciprocal' : 'Total', value: summary },
        ],
      };
    },
  };
}

function calculateDivider(values: Record<string, number>): EngineeringResult {
  const { mode, inputVoltage, targetVoltage, targetCurrentMa, loadEnabled, loadKohm, resistorTolerance, supplyTolerance } = values;
  if (![0, 1].includes(mode) || ![0, 1].includes(loadEnabled)) throw new Error('Choose a divider mode and load setting.');
  if (loadEnabled) requirePositive(loadKohm * 1000, 'Load resistance');
  for (const tolerance of [resistorTolerance, supplyTolerance]) {
    if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 50) throw new Error('Tolerances must be between 0% and 50%.');
  }
  const shared = {
    inputVoltage, loadOhm: loadEnabled ? loadKohm * 1000 : undefined,
    resistorTolerancePercent: resistorTolerance, supplyTolerancePercent: supplyTolerance,
  };
  const pair = mode === 0
    ? designVoltageDivider({ ...shared, targetVoltage, targetCurrentMa })
    : { r1Ohm: values.r1Kohm * 1000, r2Ohm: values.r2Kohm * 1000 };
  const { r1Ohm, r2Ohm } = pair;
  const a = analyzeVoltageDivider({ ...shared, r1Ohm, r2Ohm });
  const fmt = formatEngineering;
  const range = `${fmt(a.worstCaseLow)} V to ${fmt(a.worstCaseHigh)} V`;
  return {
    summary: `R1 = ${fmt(r1Ohm / 1000)} kΩ, R2 = ${fmt(r2Ohm / 1000)} kΩ, loaded Vout = ${fmt(a.loadedVoltage)} V, worst-case range = ${range}.`,
    outputs: [
      numericOutput('loadedVoltage', 'voltage', 'Loaded output', a.loadedVoltage, 'V', true),
      numericOutput('r1Kohm', 'resistance', 'Selected R1', r1Ohm / 1000, 'kΩ', mode === 0),
      numericOutput('r2Kohm', 'resistance', 'Selected R2', r2Ohm / 1000, 'kΩ', mode === 0),
      numericOutput('worstCaseLow', 'voltage', 'Worst-case low', a.worstCaseLow, 'V'),
      numericOutput('worstCaseHigh', 'voltage', 'Worst-case high', a.worstCaseHigh, 'V'),
      numericOutput('sourceCurrent', 'current', 'Source current', a.sourceCurrent * 1000, 'mA'),
      numericOutput('outputResistance', 'resistance', 'Output resistance', a.outputResistance / 1000, 'kΩ'),
      numericOutput('resistorLoss', 'power', 'Total resistor loss', a.r1Power + a.r2Power, 'W'),
      numericOutput('unloadedVoltage', 'voltage', 'Unloaded output', a.unloadedVoltage, 'V'),
      numericOutput('loadingShift', 'percentage', 'Loading shift', a.loadingErrorPercent, '%'),
      numericOutput('r1Power', 'power', 'R1 dissipation', a.r1Power, 'W'),
      numericOutput('r2Power', 'power', 'R2 dissipation', a.r2Power, 'W'),
    ],
    steps: [
      { label: 'Nominal unloaded output', value: `Vin × R2/(R1+R2) = ${fmt(a.unloadedVoltage)} V` },
      { label: 'Load-adjusted output', value: `${fmt(a.loadedVoltage)} V (${fmt(a.loadingErrorPercent)}% loading shift)` },
      { label: 'Worst-case tolerance range', value: range },
      { label: 'Resistor dissipation', value: `R1 = ${fmt(a.r1Power)} W, R2 = ${fmt(a.r2Power)} W` },
    ],
    warning: 'This model treats the load as fixed and the source as ideal. For an ADC input, include sampling transients, leakage, source-impedance limits, reference tolerance, and settling time from the datasheet.',
  };
}

const divider: EngineeringToolDefinition = {
  ...version, slug: 'voltage-divider-calculator', inputLayout: 'divider',
  fields: [
    {
      id: 'mode', label: 'Mode', quantityKind: 'mode', defaultValue: 0,
      options: [
        { value: 0, label: 'Design an E24 divider', alias: 'design' },
        { value: 1, label: 'Analyse known values', alias: 'analyse' },
      ],
    },
    { ...voltage, id: 'inputVoltage', label: 'Input voltage', min: 0 },
    { ...voltage, id: 'targetVoltage', label: 'Target output', defaultValue: 3.3, min: 0, activeWhen: (v) => Number(v.mode) === 0 },
    { ...current, id: 'targetCurrentMa', label: 'Preferred source current', unit: 'mA', defaultValue: 1, min: 0, activeWhen: (v) => Number(v.mode) === 0 },
    { ...resistance, id: 'r1Kohm', label: 'Resistor R1', unit: 'kΩ', defaultValue: 27, min: 0, activeWhen: (v) => Number(v.mode) === 1 },
    { ...resistance, id: 'r2Kohm', label: 'Resistor R2', unit: 'kΩ', defaultValue: 10, min: 0, activeWhen: (v) => Number(v.mode) === 1 },
    { id: 'resistorTolerance', label: 'Resistor tolerance', quantityKind: 'percentage', unit: '%', defaultValue: 1, min: 0, max: 50 },
    { id: 'supplyTolerance', label: 'Supply tolerance', quantityKind: 'percentage', unit: '%', defaultValue: 5, min: 0, max: 50 },
    {
      id: 'loadEnabled', label: 'Include fixed load', quantityKind: 'mode', defaultValue: 1,
      options: [{ value: 0, label: 'No', alias: 'no' }, { value: 1, label: 'Yes', alias: 'yes' }],
    },
    { ...resistance, id: 'loadKohm', label: 'Load resistance', unit: 'kΩ', defaultValue: 100, min: 0, activeWhen: (v) => Number(v.loadEnabled) === 1 },
  ],
  calculate: calculateDivider,
};

export const electricalTools = [ohmsLaw, power, rcTime, resistorNetwork(false), resistorNetwork(true), divider];
