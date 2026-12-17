import type { FormulaReference } from './formulaFixtures.ts';

// Pin references independently of the live model. Values are in the displayed units.
const version = { equationVersion: '1.0.0', ruleVersion: '1.0.0', checkedOn: '2026-12-17' };
const textbook = 'https://openstax.org/books/university-physics-volume-2/pages/';
const networks = {
  source: 'OpenStax, Resistors in Series and Parallel',
  sourceUrl: textbook + '10-2-resistors-in-series-and-parallel',
};

export const electricalFixtures: FormulaReference[] = [
  {
    ...version, slug: 'ohms-law-calculator',
    source: 'OpenStax, Ohm’s Law',
    sourceUrl: textbook + '9-4-ohms-law',
    limits: 'Signed voltage and current across an ohmic element. The divisor must be nonzero when solving for current or resistance.',
    units: { voltage: 'V', current: 'A', resistance: 'Ω' },
    cases: [
      {
        name: 'Half an amp through 100 Ω', tolerance: 1e-10,
        inputs: { solveFor: 0, current: 0.5, resistance: 100 }, expected: { voltage: 50 },
      },
      {
        name: 'Reversed 12 V across 24 Ω', tolerance: 1e-10,
        inputs: { solveFor: 1, voltage: -12, resistance: 24 }, expected: { current: -0.5 },
      },
      {
        name: 'Infer resistance from a 20 mA measurement', tolerance: 1e-10,
        inputs: { solveFor: 2, voltage: 3.3, current: 0.02 }, expected: { resistance: 165 },
      },
      {
        name: 'No current through a finite resistance', tolerance: 1e-10,
        inputs: { solveFor: 0, current: 0, resistance: 2200 }, expected: { voltage: 0 },
      },
    ],
  },
  {
    ...version, slug: 'power-calculator',
    source: 'OpenStax, Electrical Energy and Power',
    sourceUrl: textbook + '9-5-electrical-energy-and-power',
    additionalSource: { label: 'OpenStax, Work and Power for Rotational Motion', url: 'https://openstax.org/books/university-physics-volume-1/pages/10-8-work-and-power-for-rotational-motion' },
    limits: 'Instantaneous electrical power, ohmic dissipation, or fixed-axis mechanical power. AC average power may require additional phase information.',
    units: { power: 'W', powerKw: 'kW' },
    cases: [
      {
        name: 'Power at 120 V and 2 A', tolerance: 1e-10,
        inputs: { mode: 0, voltage: 120, current: 2 }, expected: { power: 240, powerKw: 0.24 },
      },
      {
        name: 'Reversed current still heats a resistor', tolerance: 1e-10,
        inputs: { mode: 1, current: -0.25, resistance: 80 }, expected: { power: 5, powerKw: 0.005 },
      },
      {
        name: '24 V across a 12 Ω resistor', tolerance: 1e-10,
        inputs: { mode: 2, voltage: 24, resistance: 12 }, expected: { power: 48, powerKw: 0.048 },
      },
      {
        name: 'Braking torque opposes rotation', tolerance: 1e-10,
        inputs: { mode: 3, torque: -12.5, omega: 200 }, expected: { power: -2500, powerKw: -2.5 },
      },
    ],
  },
  {
    ...version, slug: 'rc-time-constant-calculator',
    source: 'OpenStax, RC Circuits',
    sourceUrl: textbook + '10-5-rc-circuits',
    additionalSource: { label: 'All About Circuits, Passive RC Filters', url: 'https://www.allaboutcircuits.com/technical-articles/low-pass-filter-tutorial-basics-passive-RC-filter' },
    limits: 'One positive resistance and one positive capacitance. Charging percentages assume an ideal step from zero with no external load.',
    units: { timeConstant: 's', threeTau: 's', fiveTau: 's', cutoff: 'Hz' },
    cases: [
      {
        name: 'One second with 100 µF', tolerance: 1e-10,
        inputs: { resistance: 10000, capacitance: 0.0001 },
        expected: { timeConstant: 1, threeTau: 3, fiveTau: 5, cutoff: 0.15915494309189535 },
      },
      {
        name: 'One millisecond with 1 µF', tolerance: 1e-10,
        inputs: { resistance: 1000, capacitance: 1e-6 },
        expected: { timeConstant: 0.001, threeTau: 0.003, fiveTau: 0.005, cutoff: 159.15494309189532 },
      },
      {
        name: '100 ns with 1 nF', tolerance: 1e-10,
        inputs: { resistance: 100, capacitance: 1e-9 },
        expected: { timeConstant: 1e-7, threeTau: 3e-7, fiveTau: 5e-7, cutoff: 1591549.4309189534 },
      },
      {
        name: 'Slow 15-second network', tolerance: 1e-10,
        inputs: { resistance: 150000, capacitance: 0.0001 },
        expected: { timeConstant: 15, threeTau: 45, fiveTau: 75, cutoff: 0.01061032953945969 },
      },
    ],
  },
  {
    ...version, ...networks, slug: 'series-resistor-calculator',
    limits: 'Two to ten positive resistances carrying the same current. Lead and contact resistances are excluded.',
    units: { equivalentResistance: 'Ω' },
    cases: [
      {
        name: 'Two fractional resistances', tolerance: 1e-10,
        inputs: { count: 2, r1: 0.125, r2: 0.375 }, expected: { equivalentResistance: 0.5 },
      },
      {
        name: 'Three different values in series', tolerance: 1e-10,
        inputs: { count: 3, r1: 100, r2: 220, r3: 470 }, expected: { equivalentResistance: 790 },
      },
      {
        name: 'Ten consecutive values', tolerance: 1e-10,
        inputs: { count: 10, r1: 1, r2: 2, r3: 3, r4: 4, r5: 5, r6: 6, r7: 7, r8: 8, r9: 9, r10: 10 },
        expected: { equivalentResistance: 55 },
      },
    ],
  },
  {
    ...version, ...networks, slug: 'parallel-resistor-calculator',
    limits: 'Two to ten positive resistances across the same pair of nodes. Assumes ideal connections.',
    units: { equivalentResistance: 'Ω' },
    cases: [
      {
        name: 'Unequal 100 Ω and 200 Ω branches', tolerance: 1e-10,
        inputs: { count: 2, r1: 100, r2: 200 }, expected: { equivalentResistance: 66.66666666666667 },
      },
      {
        name: 'Three branches with unit total conductance', tolerance: 1e-10,
        inputs: { count: 3, r1: 2, r2: 3, r3: 6 }, expected: { equivalentResistance: 1 },
      },
      {
        name: 'Ten identical 47 Ω branches', tolerance: 1e-10,
        inputs: { count: 10, r1: 47, r2: 47, r3: 47, r4: 47, r5: 47, r6: 47, r7: 47, r8: 47, r9: 47, r10: 47 },
        expected: { equivalentResistance: 4.7 },
      },
    ],
  },
  {
    ...version, ...networks, slug: 'voltage-divider-calculator',
    limits: 'Ideal source and optional fixed load. Tolerance corners vary the two resistors independently. The E24 search weighs voltage error against preferred source current. Design examples have an exact pair for both targets.',
    units: {
      loadedVoltage: 'V', r1Kohm: 'kΩ', r2Kohm: 'kΩ', worstCaseLow: 'V', worstCaseHigh: 'V', sourceCurrent: 'mA',
      outputResistance: 'kΩ', resistorLoss: 'W', unloadedVoltage: 'V', loadingShift: '%', r1Power: 'W', r2Power: 'W',
    },
    cases: [
      {
        name: 'Unloaded one-third divider', tolerance: 1e-10,
        inputs: { mode: 1, inputVoltage: 12, r1Kohm: 10, r2Kohm: 5, resistorTolerance: 0, supplyTolerance: 0, loadEnabled: 0 },
        expected: {
          loadedVoltage: 4, r1Kohm: 10, r2Kohm: 5, worstCaseLow: 4, worstCaseHigh: 4, sourceCurrent: 0.8,
          outputResistance: 3.3333333333333335, resistorLoss: 0.0096, unloadedVoltage: 4, loadingShift: 0, r1Power: 0.0064, r2Power: 0.0032,
        },
      },
      {
        // At the two opposing corners the output voltages reduce to 1026/299 and 1386/299.
        name: 'Fixed load with 10% resistors and 5% supply variation', tolerance: 1e-10,
        inputs: { mode: 1, inputVoltage: 12, r1Kohm: 10, r2Kohm: 10, resistorTolerance: 10, supplyTolerance: 5, loadEnabled: 1, loadKohm: 10 },
        expected: {
          loadedVoltage: 4, r1Kohm: 10, r2Kohm: 10, worstCaseLow: 3.431438127090301, worstCaseHigh: 4.635451505016722, sourceCurrent: 0.8,
          outputResistance: 5, resistorLoss: 0.008, unloadedVoltage: 6, loadingShift: -33.33333333333333, r1Power: 0.0064, r2Power: 0.0016,
        },
      },
      {
        name: 'E24 half-supply design with no load', tolerance: 1e-10,
        inputs: { mode: 0, inputVoltage: 20, targetVoltage: 10, targetCurrentMa: 1, resistorTolerance: 1, supplyTolerance: 5, loadEnabled: 0 },
        expected: {
          loadedVoltage: 10, r1Kohm: 10, r2Kohm: 10, worstCaseLow: 9.405, worstCaseHigh: 10.605, sourceCurrent: 1,
          outputResistance: 5, resistorLoss: 0.02, unloadedVoltage: 10, loadingShift: 0, r1Power: 0.01, r2Power: 0.01,
        },
      },
      {
        name: 'E24 design with half the source current flowing into the load', tolerance: 1e-10,
        inputs: { mode: 0, inputVoltage: 15, targetVoltage: 5, targetCurrentMa: 1, resistorTolerance: 0, supplyTolerance: 0, loadEnabled: 1, loadKohm: 10 },
        expected: {
          loadedVoltage: 5, r1Kohm: 10, r2Kohm: 10, worstCaseLow: 5, worstCaseHigh: 5, sourceCurrent: 1,
          outputResistance: 5, resistorLoss: 0.0125, unloadedVoltage: 7.5, loadingShift: -33.33333333333333, r1Power: 0.01, r2Power: 0.0025,
        },
      },
    ],
  },
];
