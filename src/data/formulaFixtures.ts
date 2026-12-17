import { electricalFixtures } from './electricalFixtures.ts';

// Independent analytical examples. Expected values are fixed literals in the output's stated unit.
// Pin each record to the version checked. Never derive a fixture version from a live definition.
export interface FormulaCase {
  name: string;
  inputs: Record<string, number>;
  expected: Record<string, number | string>;
  tolerance: number;
}

export interface FormulaReference {
  slug: string;
  equationVersion: string;
  ruleVersion: string;
  checkedOn: string;
  source: string;
  sourceUrl: string;
  additionalSource?: { label: string; url: string };
  limits: string;
  units: Record<string, string>;
  cases: FormulaCase[];
}

const initialVersion = { equationVersion: '1.0.0', ruleVersion: '1.0.0', checkedOn: '2026-12-15' };
const drainage = 'https://www.fhwa.dot.gov/engineering/hydraulics/pubs/hif24006.pdf';
const resistivity = 'https://openstax.org/books/university-physics-volume-2/pages/9-3-resistivity-and-resistance';
const convection = 'https://engineeringlibrary.org/reference/convection-heat-transfer-doe-handbook';
const flow = 'https://engineeringlibrary.org/reference/head-loss-fluid-flow-doe-handbook';

export const formulaFixtures: FormulaReference[] = [
  {
    ...initialVersion, slug: 'simply-supported-beam-calculator',
    source: 'MechaniCalc, Beam Deflection Tables',
    sourceUrl: 'https://mechanicalc.com/reference/beam-deflection-tables',
    limits: 'One central point load on an elastic, prismatic beam with simple supports. Excludes self-weight and shear deflection.',
    units: { deflection: 'm', deflectionMm: 'mm', maximumMoment: 'N·m', bendingStress: 'MPa' },
    cases: [
      {
        name: '10 kN centre load on a 4 m span', tolerance: 1e-10,
        inputs: { loadN: 10000, lengthM: 4, youngsModulusGpa: 200, secondMomentM4: 8e-6, centroidDistanceM: 0.05 },
        expected: { deflection: 0.008333333333333333, deflectionMm: 8.333333333333334, maximumMoment: 10000, bendingStress: 62.5 },
      },
      {
        name: 'Double the load at fixed stiffness', tolerance: 1e-10,
        inputs: { loadN: 20000, lengthM: 4, youngsModulusGpa: 200, secondMomentM4: 8e-6, centroidDistanceM: 0.05 },
        expected: { deflection: 0.016666666666666666, deflectionMm: 16.666666666666668, maximumMoment: 20000, bendingStress: 125 },
      },
      {
        name: 'Half the span at the original load', tolerance: 1e-10,
        inputs: { loadN: 10000, lengthM: 2, youngsModulusGpa: 200, secondMomentM4: 8e-6, centroidDistanceM: 0.05 },
        expected: { deflection: 0.001041666666666667, deflectionMm: 1.041666666666667, maximumMoment: 5000, bendingStress: 31.25 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'gear-train-calculator',
    source: 'RoyMech, Spur Gears',
    sourceUrl: 'https://www.roymech.co.uk/Useful_Tables/Drive/Gears.html',
    limits: 'One gear pair at constant speed with a specified mesh efficiency. Values are magnitudes.',
    units: { outputTorque: 'N·m', outputSpeed: 'rpm', angularVelocity: 'rad/s', inputPower: 'W', outputPower: 'W' },
    cases: [
      {
        name: 'Two-to-one reduction at full efficiency', tolerance: 1e-10,
        inputs: { teeth1: 20, teeth2: 40, torqueInNm: 50, rpmIn: 1000, efficiencyPercent: 100 },
        expected: { ratio: 2, outputTorque: 100, outputSpeed: 500, angularVelocity: 52.35987755982989, inputPower: 5235.987755982989, outputPower: 5235.987755982989 },
      },
      {
        name: 'Three-to-one reduction at the same input power', tolerance: 1e-10,
        inputs: { teeth1: 20, teeth2: 60, torqueInNm: 50, rpmIn: 1000, efficiencyPercent: 100 },
        expected: { ratio: 3, outputTorque: 150, outputSpeed: 333.3333333333333, angularVelocity: 34.90658503988659, inputPower: 5235.987755982989, outputPower: 5235.987755982989 },
      },
      {
        name: 'Twofold speed increase with 10% mesh loss', tolerance: 1e-10,
        inputs: { teeth1: 40, teeth2: 20, torqueInNm: 20, rpmIn: 600, efficiencyPercent: 90 },
        expected: { ratio: 0.5, outputTorque: 9, outputSpeed: 1200, angularVelocity: 125.6637061435917, inputPower: 1256.637061435917, outputPower: 1130.973355292326 },
      },
      {
        name: 'Stationary gear pair under torque', tolerance: 1e-10,
        inputs: { teeth1: 18, teeth2: 54, torqueInNm: 15, rpmIn: 0, efficiencyPercent: 100 },
        expected: { ratio: 3, outputTorque: 45, outputSpeed: 0, angularVelocity: 0, inputPower: 0, outputPower: 0 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'shaft-torsion-calculator',
    source: 'Engineering Library, Shaft Analysis',
    sourceUrl: 'https://engineeringlibrary.org/reference/shaft-analysis-air-force-stress-manual',
    limits: 'Solid circular shaft under elastic torsion, with constant torque and no local stress concentration.',
    units: { shearStress: 'MPa', polarMoment: 'm⁴', twistRad: 'rad', twistDeg: '°' },
    cases: [
      {
        name: '100 N·m on a 30 mm diameter shaft', tolerance: 1e-10,
        inputs: { torqueNm: 100, diameterMm: 30, lengthM: 0.8, shearModulusGpa: 80 },
        expected: { shearStress: 18.86280807015056, polarMoment: 7.952156404399163e-8, twistRad: 0.012575205380100372, twistDeg: 0.7205061947899576 },
      },
      {
        name: 'Doubling the diameter at constant torque', tolerance: 1e-10,
        inputs: { torqueNm: 100, diameterMm: 60, lengthM: 0.8, shearModulusGpa: 80 },
        expected: { shearStress: 2.35785100876882, polarMoment: 1.272345024703866e-6, twistRad: 0.0007859503362562734, twistDeg: 0.04503163717437235 },
      },
      {
        name: 'A short shaft with lower shear modulus', tolerance: 1e-10,
        inputs: { torqueNm: 25, diameterMm: 20, lengthM: 0.25, shearModulusGpa: 26 },
        expected: { shearStress: 15.91549430918954, polarMoment: 1.570796326794897e-8, twistRad: 0.01530335991268224, twistDeg: 0.8768179353663846 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'helical-spring-calculator',
    source: 'RoyMech, Helical Spring Design',
    sourceUrl: 'https://www.roymech.co.uk/Useful_Tables/Springs/Springs_helical.html',
    limits: 'Round wire and an axial load. The Wahl correction covers curvature and direct shear. Fatigue and coil contact are excluded.',
    units: { shearStress: 'MPa', springRate: 'N/m', deflection: 'm' },
    cases: [
      {
        name: 'Eight active coils with a spring index of six', tolerance: 1e-10,
        inputs: { loadN: 100, wireDiameterMm: 3, meanDiameterMm: 18, activeCoils: 8, shearModulusGpa: 80 },
        expected: { springIndex: 6, wahlFactor: 1.2525, shearStress: 212.63100397077218, springRate: 17361.11111111111, deflection: 0.00576 },
      },
      {
        name: 'Four active coils at the same index', tolerance: 1e-10,
        inputs: { loadN: 100, wireDiameterMm: 3, meanDiameterMm: 18, activeCoils: 4, shearModulusGpa: 80 },
        expected: { springIndex: 6, wahlFactor: 1.2525, shearStress: 212.6310039707722, springRate: 34722.22222222222, deflection: 0.00288 },
      },
      {
        name: 'Larger coil diameter at a spring index of ten', tolerance: 1e-10,
        inputs: { loadN: 80, wireDiameterMm: 4, meanDiameterMm: 40, activeCoils: 8, shearModulusGpa: 72 },
        expected: { springIndex: 10, wahlFactor: 1.144833333333333, shearStress: 145.7647072130972, springRate: 4500, deflection: 0.01777777777777778 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'manning-flow-calculator',
    source: 'FHWA, Urban Drainage Design Manual, HEC-22', sourceUrl: drainage,
    limits: 'Uniform open-channel flow with rectangular wetted area and prescribed roughness in SI units.',
    units: { discharge: 'm³/s', flowArea: 'm²', hydraulicRadius: 'm', velocity: 'm/s' },
    cases: [
      {
        name: 'Hydraulic radius of exactly one metre', tolerance: 1e-10,
        inputs: { widthM: 4, depthM: 2, slope: 0.0004, roughnessN: 0.02 },
        expected: { discharge: 8, flowArea: 8, hydraulicRadius: 1, velocity: 1 },
      },
      {
        name: 'A shallow channel with a 0.5 m hydraulic radius', tolerance: 1e-10,
        inputs: { widthM: 2, depthM: 1, slope: 0.0009, roughnessN: 0.015 },
        expected: { discharge: 2.519842099789746, flowArea: 2, hydraulicRadius: 0.5, velocity: 1.259921049894873 },
      },
      {
        name: 'A square channel with a 0.5 m hydraulic radius', tolerance: 1e-10,
        inputs: { widthM: 1.5, depthM: 1.5, slope: 0.0001, roughnessN: 0.025 },
        expected: { discharge: 0.566964472452693, flowArea: 2.25, hydraulicRadius: 0.5, velocity: 0.2519842099789746 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'euler-buckling-calculator',
    source: 'Engineering Library, Analysis of Simple Columns',
    sourceUrl: 'https://engineeringlibrary.org/reference/simple-column-analysis-air-force-stress-manual',
    limits: 'Ideal elastic buckling of an initially straight, slender column. Check the proportional limit separately.',
    units: { criticalLoad: 'N', criticalStress: 'MPa', effectiveLength: 'm' },
    cases: [
      {
        name: 'Pinned ends and slenderness ratio 200', tolerance: 1e-10,
        inputs: { youngsModulusGpa: 200, secondMomentM4: 1e-7, lengthM: 2, kFactor: 1, areaM2: 0.001 },
        expected: { criticalLoad: 49348.02200544679, criticalStress: 49.34802200544679, effectiveLength: 2, slenderness: 200 },
      },
      {
        name: 'Fixed-free column with twice the effective length', tolerance: 1e-10,
        inputs: { youngsModulusGpa: 200, secondMomentM4: 1e-7, lengthM: 2, kFactor: 2, areaM2: 0.001 },
        expected: { criticalLoad: 12337.0055013617, criticalStress: 12.3370055013617, effectiveLength: 4, slenderness: 400 },
      },
      {
        name: 'Fixed ends and a lower elastic modulus', tolerance: 1e-10,
        inputs: { youngsModulusGpa: 70, secondMomentM4: 1e-7, lengthM: 2, kFactor: 0.5, areaM2: 0.001 },
        expected: { criticalLoad: 69087.2308076255, criticalStress: 69.0872308076255, effectiveLength: 1, slenderness: 100 },
      },
      {
        name: 'Fixed and pinned ends at an effective-length factor of 0.7', tolerance: 1e-10,
        inputs: { youngsModulusGpa: 200, secondMomentM4: 1e-7, lengthM: 2, kFactor: 0.7, areaM2: 0.001 },
        expected: { criticalLoad: 100710.2489907077, criticalStress: 100.7102489907077, effectiveLength: 1.4, slenderness: 140 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'rational-runoff-calculator',
    source: 'FHWA, Urban Drainage Design Manual, HEC-22', sourceUrl: drainage,
    limits: 'Small catchment with uniform design rainfall and a constant runoff coefficient. Produces peak flow only.',
    units: { peakDischarge: 'm³/s', intensity: 'mm/h', catchmentArea: 'ha' },
    cases: [
      {
        name: 'Half of 36 mm/h over ten hectares', tolerance: 1e-10,
        inputs: { runoffCoefficient: 0.5, intensityMmPerHour: 36, areaHectares: 10 },
        expected: { peakDischarge: 0.5, runoffCoefficient: 0.5, intensity: 36, catchmentArea: 10 },
      },
      {
        name: 'All rainfall contributes to peak flow', tolerance: 1e-10,
        inputs: { runoffCoefficient: 1, intensityMmPerHour: 72, areaHectares: 1 },
        expected: { peakDischarge: 0.2, runoffCoefficient: 1, intensity: 72, catchmentArea: 1 },
      },
      {
        name: 'Half-hectare catchment with a low runoff coefficient', tolerance: 1e-10,
        inputs: { runoffCoefficient: 0.12, intensityMmPerHour: 30, areaHectares: 0.5 },
        expected: { peakDischarge: 0.005, runoffCoefficient: 0.12, intensity: 30, catchmentArea: 0.5 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'section-modulus-calculator',
    source: 'MechaniCalc, Beam Stress and Deflection',
    sourceUrl: 'https://mechanicalc.com/reference/beam-analysis',
    limits: 'Solid rectangular section in elastic bending about the centroidal axis parallel to its width.',
    units: { secondMoment: 'm⁴', sectionModulus: 'm³', bendingStress: 'MPa' },
    cases: [
      {
        name: 'Rectangular section, 100 mm by 200 mm', tolerance: 1e-10,
        inputs: { widthM: 0.1, heightM: 0.2, momentNm: 8000 },
        expected: { secondMoment: 0.00006666666666666667, sectionModulus: 0.0006666666666666666, bendingStress: 12 },
      },
      {
        name: 'Turn the 100 mm by 200 mm section on its side', tolerance: 1e-10,
        inputs: { widthM: 0.2, heightM: 0.1, momentNm: 8000 },
        expected: { secondMoment: 1.666666666666667e-5, sectionModulus: 0.0003333333333333333, bendingStress: 24 },
      },
      {
        name: 'Square section with a 120 mm side', tolerance: 1e-10,
        inputs: { widthM: 0.12, heightM: 0.12, momentNm: 2880 },
        expected: { secondMoment: 1.728e-5, sectionModulus: 0.000288, bendingStress: 10 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'ideal-gas-calculator',
    source: 'OpenStax College Physics, The Ideal Gas Law',
    sourceUrl: 'https://openstax.org/books/college-physics/pages/13-3-the-ideal-gas-law',
    limits: 'Absolute pressure and temperature for an ideal gas. Uses a molar gas constant of 8.314462618 J/(mol·K).',
    units: { pressure: 'Pa', volume: 'm³', amount: 'mol', temperature: 'K' },
    cases: [
      {
        name: 'One mole at 300 K in 30 litres', tolerance: 1e-10,
        inputs: { solveCode: 0, pressurePa: 0, volumeM3: 0.03, amountMol: 1, temperatureK: 300 },
        expected: { pressure: 83144.62618, volume: 0.03, amount: 1, temperature: 300 },
      },
      {
        name: 'Solve for volume at 100 kPa', tolerance: 1e-10,
        inputs: { solveCode: 1, pressurePa: 100000, volumeM3: 0, amountMol: 2, temperatureK: 300 },
        expected: { pressure: 100000, volume: 0.049886775708, amount: 2, temperature: 300 },
      },
      {
        name: 'Solve for amount from a 10 L sample', tolerance: 1e-10,
        inputs: { solveCode: 2, pressurePa: 207861.56545, volumeM3: 0.01, amountMol: 0, temperatureK: 250 },
        expected: { pressure: 207861.56545, volume: 0.01, amount: 1, temperature: 250 },
      },
      {
        name: 'Solve for temperature with half a mole', tolerance: 1e-10,
        inputs: { solveCode: 3, pressurePa: 166289.25236, volumeM3: 0.01, amountMol: 0.5, temperatureK: 0 },
        expected: { pressure: 166289.25236, volume: 0.01, amount: 0.5, temperature: 400 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'bernoulli-calculator',
    source: 'OpenStax College Physics, Bernoulli’s Equation',
    sourceUrl: 'https://openstax.org/books/college-physics/pages/12-2-bernoullis-equation',
    limits: 'Steady incompressible flow along a streamline. Ignores losses and external work.',
    units: { velocity: 'm/s', specificEnergy: 'J/kg', velocityHead: 'J/kg' },
    cases: [
      {
        name: 'Equal elevations with a 4 kPa pressure drop', tolerance: 1e-10,
        inputs: { pressure1Pa: 104000, pressure2Pa: 100000, elevation1M: 0, elevation2M: 0, velocity1Ms: 1, densityKgM3: 1000 },
        expected: { velocity: 3, specificEnergy: 104.5, velocityHead: 0.5 },
      },
      {
        name: 'Stagnation at a pressure rise of 2 kPa', tolerance: 1e-10,
        inputs: { pressure1Pa: 100000, pressure2Pa: 102000, elevation1M: 0, elevation2M: 0, velocity1Ms: 2, densityKgM3: 1000 },
        expected: { velocity: 0, specificEnergy: 102, velocityHead: 2 },
      },
      {
        name: 'One metre of elevation converted into kinetic energy', tolerance: 1e-10,
        inputs: { pressure1Pa: 90000, pressure2Pa: 90000, elevation1M: 1, elevation2M: 0, velocity1Ms: 0, densityKgM3: 900 },
        expected: { velocity: 4.428690551393267, specificEnergy: 109.80665, velocityHead: 0 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'darcy-weisbach-calculator',
    source: 'DOE Fundamentals Handbook, Head Loss', sourceUrl: flow,
    limits: 'Straight pipe with a supplied Darcy friction factor. Excludes fittings and elevation changes.',
    units: { headLoss: 'm', pressureDrop: 'Pa', pressureDropKpa: 'kPa' },
    cases: [
      {
        name: 'A thousand pipe diameters at 2 m/s', tolerance: 1e-10,
        inputs: { frictionFactor: 0.02, lengthM: 50, diameterM: 0.05, velocityMs: 2, densityKgM3: 1000 },
        expected: { headLoss: 4.078864851911713, pressureDrop: 40000, pressureDropKpa: 40 },
      },
      {
        name: 'Half the speed gives a quarter of the head loss', tolerance: 1e-10,
        inputs: { frictionFactor: 0.02, lengthM: 50, diameterM: 0.05, velocityMs: 1, densityKgM3: 1000 },
        expected: { headLoss: 1.019716212977928, pressureDrop: 10000, pressureDropKpa: 10 },
      },
      {
        name: 'Denser fluid with a shorter pipe', tolerance: 1e-10,
        inputs: { frictionFactor: 0.04, lengthM: 10, diameterM: 0.1, velocityMs: 3, densityKgM3: 1250 },
        expected: { headLoss: 1.835489183360271, pressureDrop: 22500, pressureDropKpa: 22.5 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'carnot-efficiency-calculator',
    source: 'OpenStax University Physics, The Carnot Cycle',
    sourceUrl: 'https://openstax.org/books/university-physics-volume-2/pages/4-5-the-carnot-cycle',
    limits: 'Upper bound for a reversible heat engine between two constant temperatures above absolute zero.',
    units: { efficiency: '%', hotTemperature: 'K', coldTemperature: 'K' },
    cases: [
      {
        name: 'Absolute temperatures in a two-to-one ratio', tolerance: 1e-10,
        inputs: { hotTemperatureC: 326.85, coldTemperatureC: 26.85 },
        expected: { efficiency: 50, efficiencyRatio: 0.5, hotTemperature: 600, coldTemperature: 300 },
      },
      {
        name: 'Reservoirs below zero Celsius', tolerance: 1e-10,
        inputs: { hotTemperatureC: -23.15, coldTemperatureC: -73.15000000000001 },
        expected: { efficiency: 20, efficiencyRatio: 0.2, hotTemperature: 250, coldTemperature: 200 },
      },
      {
        name: 'A one-kelvin difference at 400 K', tolerance: 1e-10,
        inputs: { hotTemperatureC: 126.85, coldTemperatureC: 125.85 },
        expected: { efficiency: 0.25, efficiencyRatio: 0.0025, hotTemperature: 400, coldTemperature: 399 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'lmtd-heat-exchanger-calculator',
    source: 'DOE Fundamentals Handbook, Convection Heat Transfer', sourceUrl: convection,
    limits: 'Positive terminal temperature differences with constant overall heat transfer coefficient and no correction factor.',
    units: { lmtd: 'K', heatRate: 'W', heatRateKw: 'kW' },
    cases: [
      {
        name: 'Equal terminal differences, the logarithmic limit', tolerance: 1e-10,
        inputs: { deltaT1K: 20, deltaT2K: 20, overallU: 100, areaM2: 4 },
        expected: { lmtd: 20, heatRate: 8000, heatRateKw: 8 },
      },
      {
        name: 'Terminal temperature differences in a two-to-one ratio', tolerance: 1e-10,
        inputs: { deltaT1K: 20, deltaT2K: 10, overallU: 100, areaM2: 4 },
        expected: { lmtd: 14.426950408889635, heatRate: 5770.780163555854, heatRateKw: 5.770780163555854 },
      },
      {
        name: 'Smaller terminal difference first, with a fourfold ratio', tolerance: 1e-10,
        inputs: { deltaT1K: 10, deltaT2K: 40, overallU: 500, areaM2: 2 },
        expected: { lmtd: 21.64042561333445, heatRate: 21640.42561333445, heatRateKw: 21.64042561333445 },
      },
      {
        name: 'Nearly equal differences approaching the logarithmic limit', tolerance: 1e-10,
        inputs: { deltaT1K: 20, deltaT2K: 20.00000000001, overallU: 250, areaM2: 4 },
        expected: { lmtd: 20.000000000005, heatRate: 20000.000000005, heatRateKw: 20.000000000005 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'reynolds-number-calculator',
    source: 'DOE Fundamentals Handbook, Head Loss', sourceUrl: flow,
    limits: 'Internal pipe flow with constant properties. Uses indicative transition bounds of 2,300 and 4,000.',
    units: { kinematicViscosity: 'm²/s' },
    cases: [
      {
        name: '50 mm pipe carrying water at 2 m/s', tolerance: 1e-10,
        inputs: { densityKgM3: 1000, velocityMs: 2, diameterM: 0.05, dynamicViscosityPaS: 0.001 },
        expected: { reynoldsNumber: 100000, flowRegime: 'turbulent', kinematicViscosity: 1e-6 },
      },
      {
        name: 'Laminar flow below the transition band', tolerance: 1e-10,
        inputs: { densityKgM3: 1000, velocityMs: 0.2, diameterM: 0.01, dynamicViscosityPaS: 0.001 },
        expected: { reynoldsNumber: 2000, flowRegime: 'laminar', kinematicViscosity: 1e-6 },
      },
      {
        name: 'Lower transition threshold at 2300', tolerance: 1e-10,
        inputs: { densityKgM3: 1000, velocityMs: 2.3, diameterM: 0.01, dynamicViscosityPaS: 0.01 },
        expected: { reynoldsNumber: 2300, flowRegime: 'transitional', kinematicViscosity: 1e-5 },
      },
      {
        name: 'Upper transition threshold at 4000', tolerance: 1e-10,
        inputs: { densityKgM3: 1000, velocityMs: 4, diameterM: 0.01, dynamicViscosityPaS: 0.01 },
        expected: { reynoldsNumber: 4000, flowRegime: 'transitional', kinematicViscosity: 1e-5 },
      },
      {
        name: 'One unit above the transition band', tolerance: 1e-10,
        inputs: { densityKgM3: 1000, velocityMs: 4.001, diameterM: 0.01, dynamicViscosityPaS: 0.01 },
        expected: { reynoldsNumber: 4001, flowRegime: 'turbulent', kinematicViscosity: 1e-5 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'solution-dilution-calculator',
    source: 'OpenStax Chemistry, Molarity',
    sourceUrl: 'https://openstax.org/books/chemistry-atoms-first-2e/pages/6-3-molarity',
    limits: 'Conserved solute with a single consistent volume scale and concentration scale. Values have no assumed unit.',
    units: {},
    cases: [
      {
        name: 'Fourfold decrease in concentration', tolerance: 1e-10,
        inputs: { solveCode: 3, concentration1: 2, volume1: 0.5, concentration2: 0.5, volume2: 0 },
        expected: { concentration1: 2, volume1: 0.5, concentration2: 0.5, volume2: 2 },
      },
      {
        name: 'Recover the stock concentration', tolerance: 1e-10,
        inputs: { solveCode: 0, concentration1: 0, volume1: 25, concentration2: 0.4, volume2: 250 },
        expected: { concentration1: 4, volume1: 25, concentration2: 0.4, volume2: 250 },
      },
      {
        name: 'Find the volume of stock needed', tolerance: 1e-10,
        inputs: { solveCode: 1, concentration1: 0.2, volume1: 0, concentration2: 0.05, volume2: 100 },
        expected: { concentration1: 0.2, volume1: 25, concentration2: 0.05, volume2: 100 },
      },
      {
        name: 'Calculate the final concentration', tolerance: 1e-10,
        inputs: { solveCode: 2, concentration1: 1.5, volume1: 40, concentration2: 0, volume2: 120 },
        expected: { concentration1: 1.5, volume1: 40, concentration2: 0.5, volume2: 120 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'thermal-expansion-calculator',
    source: 'OpenStax College Physics, Thermal Expansion of Solids and Liquids',
    sourceUrl: 'https://openstax.org/books/college-physics/pages/13-2-thermal-expansion-of-solids-and-liquids',
    limits: 'Free expansion under a uniform temperature change with a constant linear coefficient.',
    units: { lengthChange: 'm', finalLength: 'm' },
    cases: [
      {
        name: 'A 10 m length cooled by 50 K', tolerance: 1e-10,
        inputs: { alphaPerK: 0.000012, lengthM: 10, deltaTK: -50 },
        expected: { lengthChange: -0.006, finalLength: 9.994, thermalStrain: -0.0006 },
      },
      {
        name: 'No temperature change', tolerance: 1e-10,
        inputs: { alphaPerK: 1.2e-5, lengthM: 10, deltaTK: 0 },
        expected: { lengthChange: 0, finalLength: 10, thermalStrain: 0 },
      },
      {
        name: 'Positive strain after an 80 K increase', tolerance: 1e-10,
        inputs: { alphaPerK: 2.5e-5, lengthM: 2.5, deltaTK: 80 },
        expected: { lengthChange: 0.005, finalLength: 2.505, thermalStrain: 0.002 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'stress-strain-calculator',
    source: 'OpenStax University Physics, Stress, Strain and Elastic Modulus',
    sourceUrl: 'https://openstax.org/books/university-physics-volume-1/pages/12-3-stress-strain-and-elastic-modulus',
    limits: 'Uniform axial tensile loading using original dimensions. Modulus assumes linear elastic behaviour.',
    units: { stress: 'MPa', elasticModulus: 'GPa' },
    cases: [
      {
        name: 'Tension at one fifth of the specified yield stress', tolerance: 1e-10,
        inputs: { forceN: 50000, areaM2: 0.001, elongationM: 0.00025, lengthM: 1, yieldStressPa: 250000000 },
        expected: { stress: 50, strain: 0.00025, elasticModulus: 200, safetyFactor: 5 },
      },
      {
        name: 'A stress equal to the specified yield stress', tolerance: 1e-10,
        inputs: { forceN: 100000, areaM2: 0.0005, elongationM: 0.002, lengthM: 2, yieldStressPa: 200000000 },
        expected: { stress: 200, strain: 0.001, elasticModulus: 200, safetyFactor: 1 },
      },
      {
        name: 'A quarter-metre specimen at one third of yield', tolerance: 1e-10,
        inputs: { forceN: 7000, areaM2: 0.0001, elongationM: 0.00025, lengthM: 0.25, yieldStressPa: 210000000 },
        expected: { stress: 70, strain: 0.001, elasticModulus: 70, safetyFactor: 3 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'pump-power-calculator',
    source: 'US Department of Energy, Improving Pumping System Performance',
    sourceUrl: 'https://www.energy.gov/sites/default/files/2014/05/f16/pump.pdf#page=113',
    limits: 'Steady flow, specified total head, constant density and efficiency. Excludes changing operating points.',
    units: { hydraulicPower: 'kW', shaftPower: 'kW', massFlow: 'kg/s' },
    cases: [
      {
        name: '50 litres per second through 20 m of head', tolerance: 1e-10,
        inputs: { densityKgM3: 1000, flowM3s: 0.05, headM: 20, efficiencyPercent: 80 },
        expected: { hydraulicPower: 9.80665, shaftPower: 12.2583125, massFlow: 50 },
      },
      {
        name: 'Ideal efficiency with no shaft losses', tolerance: 1e-10,
        inputs: { densityKgM3: 1000, flowM3s: 0.01, headM: 10, efficiencyPercent: 100 },
        expected: { hydraulicPower: 0.980665, shaftPower: 0.980665, massFlow: 10 },
      },
      {
        name: 'A less dense fluid at 50% efficiency', tolerance: 1e-10,
        inputs: { densityKgM3: 800, flowM3s: 0.025, headM: 5, efficiencyPercent: 50 },
        expected: { hydraulicPower: 0.980665, shaftPower: 1.96133, massFlow: 20 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'principal-stress-calculator',
    source: 'University of Illinois Mechanics Reference, Stress Transformation',
    sourceUrl: 'https://www.mechref.org/sol/stress_transformation/',
    limits: 'In-plane stresses with tension positive. Out-of-plane stress is excluded from ranking.',
    units: { principalStress1: 'MPa', principalStress2: 'MPa', maximumShear: 'MPa', principalAngle: '°' },
    cases: [
      {
        name: 'Pure shear of 30 MPa', tolerance: 1e-10,
        inputs: { sigmaXPa: 0, sigmaYPa: 0, tauXyPa: 30000000 },
        expected: { principalStress1: 30, principalStress2: -30, maximumShear: 30, principalAngle: 45 },
      },
      {
        name: 'Orthogonal compression with no applied shear', tolerance: 1e-10,
        inputs: { sigmaXPa: -10000000, sigmaYPa: -40000000, tauXyPa: 0 },
        expected: { principalStress1: -10, principalStress2: -40, maximumShear: 15, principalAngle: 0 },
      },
      {
        name: 'Mixed loading with a negative principal angle', tolerance: 1e-10,
        inputs: { sigmaXPa: 50000000, sigmaYPa: -10000000, tauXyPa: -40000000 },
        expected: { principalStress1: 70, principalStress2: -30, maximumShear: 50, principalAngle: -26.56505117707799 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'convection-heat-transfer-calculator',
    source: 'DOE Fundamentals Handbook, Convection Heat Transfer', sourceUrl: convection,
    limits: 'Constant film coefficient and uniform surface temperature. Radiation and conduction are separate heat paths.',
    units: { heatRate: 'W', heatFlux: 'W/m²' },
    cases: [
      {
        name: 'Two square metres at 40 K above the fluid', tolerance: 1e-10,
        inputs: { hWm2k: 25, areaM2: 2, deltaTK: 40 },
        expected: { heatRate: 2000, heatFlux: 1000 },
      },
      {
        name: 'Heat flowing from the fluid to a cooler surface', tolerance: 1e-10,
        inputs: { hWm2k: 80, areaM2: 0.25, deltaTK: -15 },
        expected: { heatRate: -300, heatFlux: -1200 },
      },
      {
        name: 'Equal surface and fluid temperatures', tolerance: 1e-10,
        inputs: { hWm2k: 10, areaM2: 8, deltaTK: 0 },
        expected: { heatRate: 0, heatFlux: 0 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'led-resistor-designer',
    source: 'All About Circuits, Series LED Resistor',
    sourceUrl: 'https://www.allaboutcircuits.com/tools/led-resistor-calculator/',
    limits: 'Fixed forward voltages at nominal current. Selects the next suitable E24 value and allows twice the nominal resistor loss.',
    units: { recommendedResistance: 'Ω', expectedCurrent: 'mA', resistorPower: 'W', powerRating: 'W' },
    cases: [
      {
        name: 'Three 2 V LEDs with a 6 V resistor drop', tolerance: 1e-10,
        inputs: { supplyVoltage: 12, forwardVoltage: 2, ledCount: 3, targetCurrentMa: 20 },
        expected: { recommendedResistance: 300, expectedCurrent: 20, resistorPower: 0.12, powerRating: 0.25 },
      },
      {
        name: 'Round a 125 Ω target up to the next E24 resistor', tolerance: 1e-10,
        inputs: { supplyVoltage: 5, forwardVoltage: 2.5, ledCount: 1, targetCurrentMa: 20 },
        expected: { recommendedResistance: 130, expectedCurrent: 19.23076923076923, resistorPower: 0.04807692307692308, powerRating: 0.125 },
      },
      {
        name: 'Cross an E24 decade from a 950 Ω target', tolerance: 1e-10,
        inputs: { supplyVoltage: 24, forwardVoltage: 2.5, ledCount: 2, targetCurrentMa: 20 },
        expected: { recommendedResistance: 1000, expectedCurrent: 19, resistorPower: 0.361, powerRating: 1 },
      },
      {
        name: 'Doubled loss exactly equals the 125 mW rating', tolerance: 1e-10,
        inputs: { supplyVoltage: 3, forwardVoltage: 2, ledCount: 1, targetCurrentMa: 62.5 },
        expected: { recommendedResistance: 16, expectedCurrent: 62.5, resistorPower: 0.0625, powerRating: 0.125 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'pcb-trace-voltage-drop-calculator',
    source: 'OpenStax University Physics, Resistivity and Resistance', sourceUrl: resistivity,
    limits: 'Uniform copper section at 20 °C with resistivity 1.724 × 10⁻⁸ Ω·m. No vias or self-heating.',
    units: { traceResistance: 'Ω', voltageDrop: 'V', copperLoss: 'W', currentDensity: 'A/mm²' },
    cases: [
      {
        name: 'A 100 mm copper trace with a 0.05 mm² cross-section', tolerance: 1e-10,
        inputs: { lengthMm: 100, widthMm: 1, thicknessUm: 50, currentA: 2 },
        expected: { traceResistance: 0.03448, voltageDrop: 0.06896, copperLoss: 0.13792, currentDensity: 40 },
      },
      {
        name: 'Double the trace width at constant load', tolerance: 1e-10,
        inputs: { lengthMm: 100, widthMm: 2, thicknessUm: 50, currentA: 2 },
        expected: { traceResistance: 0.01724, voltageDrop: 0.03448, copperLoss: 0.06895999999999999, currentDensity: 20 },
      },
      {
        name: 'A 35 µm layer with a 0.07 mm² cross-section', tolerance: 1e-10,
        inputs: { lengthMm: 35, widthMm: 2, thicknessUm: 35, currentA: 3.5 },
        expected: { traceResistance: 0.008619999999999999, voltageDrop: 0.03017, copperLoss: 0.105595, currentDensity: 50 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'series-rlc-resonance-calculator',
    source: 'All About Circuits, LC Resonant Frequency',
    sourceUrl: 'https://www.allaboutcircuits.com/tools/lc-resonance-calculator/',
    limits: 'Ideal lumped elements in series with total loss represented by the specified resistance.',
    units: { resonantFrequency: 'Hz', angularFrequency: 'rad/s', bandwidth: 'Hz' },
    cases: [
      {
        name: '10 mH and 1 µF with quality factor 10', tolerance: 1e-10,
        inputs: { resistanceOhm: 10, inductanceMh: 10, capacitanceNf: 1000 },
        expected: { resonantFrequency: 1591.5494309189535, angularFrequency: 10000, qualityFactor: 10, bandwidth: 159.15494309189535 },
      },
      {
        name: 'A critically damped circuit with quality factor 0.5', tolerance: 1e-10,
        inputs: { resistanceOhm: 200, inductanceMh: 1, capacitanceNf: 100 },
        expected: { resonantFrequency: 15915.49430918953, angularFrequency: 100000, qualityFactor: 0.5, bandwidth: 31830.98861837907 },
      },
      {
        name: 'Four times the inductance at unchanged capacitance', tolerance: 1e-10,
        inputs: { resistanceOhm: 10, inductanceMh: 40, capacitanceNf: 1000 },
        expected: { resonantFrequency: 795.7747154594767, angularFrequency: 5000, qualityFactor: 20, bandwidth: 39.78873577297384 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'three-phase-power-calculator',
    source: 'Electrical Installation Guide, Definition of Reactive Power',
    sourceUrl: 'https://www.electrical-installation.org/enwiki/Definition_of_reactive_power',
    limits: 'Balanced sinusoidal load with RMS line voltage and current. Reactive power is reported as a magnitude.',
    units: { inputPower: 'kW', apparentPower: 'kVA', reactivePower: 'kVAr', outputPower: 'kW' },
    cases: [
      {
        name: '400 V line voltage, power factor 0.8 and 90% efficiency', tolerance: 1e-10,
        inputs: { lineVoltage: 400, lineCurrent: 20, powerFactor: 0.8, efficiencyPercent: 90 },
        expected: { inputPower: 11.085125168440815, apparentPower: 13.856406460551018, reactivePower: 8.31384387633061, outputPower: 9.976612651596733 },
      },
      {
        name: 'Unity power factor at full efficiency', tolerance: 1e-10,
        inputs: { lineVoltage: 480, lineCurrent: 12.5, powerFactor: 1, efficiencyPercent: 100 },
        expected: { inputPower: 10.39230484541326, apparentPower: 10.39230484541326, reactivePower: 0, outputPower: 10.39230484541326 },
      },
      {
        name: 'Reactive power greater than real power', tolerance: 1e-10,
        inputs: { lineVoltage: 200, lineCurrent: 25, powerFactor: 0.6, efficiencyPercent: 80 },
        expected: { inputPower: 5.196152422706632, apparentPower: 8.660254037844386, reactivePower: 6.928203230275509, outputPower: 4.156921938165305 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'battery-runtime-calculator',
    source: 'US Department of Energy, Electrical Systems Reference Guide',
    sourceUrl: 'https://www.energy.gov/sites/prod/files/2013/10/f4/QSR-ElectricalSafetySystems.pdf#page=210',
    limits: 'Constant load at nominal voltage. Capacity derating and conversion losses are fixed fractions.',
    units: { runtime: 'h', usableEnergy: 'Wh', nameplateEnergy: 'Wh', batteryCurrent: 'A' },
    cases: [
      {
        name: 'A 1200 Wh battery with 540 Wh delivered to a 54 W load', tolerance: 1e-10,
        inputs: { capacityAh: 100, nominalVoltage: 12, loadWatts: 54, efficiencyPercent: 90, usablePercent: 50 },
        expected: { runtime: 10, usableEnergy: 540, nameplateEnergy: 1200, batteryCurrent: 5 },
      },
      {
        name: 'The upper bound with no derating or loss', tolerance: 1e-10,
        inputs: { capacityAh: 5, nominalVoltage: 24, loadWatts: 60, efficiencyPercent: 100, usablePercent: 100 },
        expected: { runtime: 2, usableEnergy: 120, nameplateEnergy: 120, batteryCurrent: 2.5 },
      },
      {
        name: 'Independent energy reserve and converter losses', tolerance: 1e-10,
        inputs: { capacityAh: 20, nominalVoltage: 48, loadWatts: 384, efficiencyPercent: 80, usablePercent: 75 },
        expected: { runtime: 1.5, usableEnergy: 576, nameplateEnergy: 960, batteryCurrent: 10 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'adc-resolution-calculator',
    source: 'Analog Devices, The Essential Guide to Data Conversion',
    sourceUrl: 'https://www.analog.com/media/en/technical-documentation/technical-articles/adi-data-conversion.pdf',
    limits: 'Ideal unipolar converter with nearest-code rounding, bounded at the maximum code. Excludes analogue errors.',
    units: { lsbSize: 'mV', quantizationError: 'mV' },
    cases: [
      {
        name: 'A 1 mV step with top-code saturation', tolerance: 1e-10,
        inputs: { bits: 12, referenceVoltage: 4.096, inputVoltage: 4.096 },
        expected: { lsbSize: 1, digitalCode: '4095 / 4095', hexCode: '0xFFF', quantizationError: -1 },
      },
      {
        name: 'Zero input on an eight-bit converter', tolerance: 1e-10,
        inputs: { bits: 8, referenceVoltage: 2.56, inputVoltage: 0 },
        expected: { lsbSize: 10, digitalCode: '0 / 255', hexCode: '0x0', quantizationError: 0 },
      },
      {
        name: 'Half an LSB rounds up at the first code transition', tolerance: 1e-10,
        inputs: { bits: 3, referenceVoltage: 4, inputVoltage: 0.25 },
        expected: { lsbSize: 500, digitalCode: '1 / 7', hexCode: '0x1', quantizationError: 250 },
      },
      {
        name: 'Unsigned code at the midpoint of the 32-bit range', tolerance: 1e-10,
        inputs: { bits: 32, referenceVoltage: 4, inputVoltage: 2 },
        expected: { lsbSize: 9.313225746154785e-7, digitalCode: '2147483648 / 4294967295', hexCode: '0x80000000', quantizationError: 0 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'rc-low-pass-filter-designer',
    source: 'All About Circuits, Passive RC Filters',
    sourceUrl: 'https://www.allaboutcircuits.com/technical-articles/low-pass-filter-tutorial-basics-passive-RC-filter',
    limits: 'Single-pole, unloaded RC network driven by an ideal voltage source. Rise time uses 2.2 time constants.',
    units: { cutoffFrequency: 'Hz', attenuation: 'dB', phase: '°', riseTime: 's' },
    cases: [
      {
        name: 'A 1 ms time constant evaluated at cutoff', tolerance: 1e-10,
        inputs: { resistanceKohm: 10, capacitanceNf: 100, signalFrequencyHz: 159.15494309189535 },
        expected: { cutoffFrequency: 159.15494309189535, gain: 0.7071067811865476, attenuation: -3.010299956639812, phase: -45, riseTime: 0.0022 },
      },
      {
        name: 'Half of cutoff with a 0.1 ms time constant', tolerance: 1e-10,
        inputs: { resistanceKohm: 1, capacitanceNf: 100, signalFrequencyHz: 795.7747154594767 },
        expected: { cutoffFrequency: 1591.549430918953, gain: 0.8944271909999159, attenuation: -0.9691001300805639, phase: -26.56505117707799, riseTime: 0.00022 },
      },
      {
        name: 'A decade above cutoff at a 10 ms time constant', tolerance: 1e-10,
        inputs: { resistanceKohm: 10, capacitanceNf: 1000, signalFrequencyHz: 159.1549430918953 },
        expected: { cutoffFrequency: 15.91549430918953, gain: 0.09950371902099892, attenuation: -20.04321373782643, phase: -84.28940686250036, riseTime: 0.022 },
      },
    ],
  },
  {
    ...initialVersion, slug: 'dc-wire-voltage-drop-designer',
    source: 'OpenStax University Physics, Resistivity and Resistance', sourceUrl: resistivity,
    limits: 'Uniform copper or aluminium supply and return conductors. The voltage criterion excludes cable heating and ampacity.',
    units: { roundTripResistance: 'Ω', voltageDrop: 'V', dropPercent: '%', deliveredVoltage: 'V', cableLoss: 'W', minimumArea: 'mm²' },
    cases: [
      {
        name: 'A 20 m copper loop exceeding its 3% target', tolerance: 1e-10,
        inputs: { materialCode: 0, oneWayLengthM: 10, conductorAreaMm2: 2.5, currentA: 10, systemVoltage: 12, conductorTemperatureC: 20, maxDropPercent: 3 },
        expected: { roundTripResistance: 0.13792, voltageDrop: 1.3792, dropPercent: 11.493333333333334, deliveredVoltage: 10.6208, cableLoss: 13.792, minimumArea: 9.577777777777778, dropCheck: 'Review' },
      },
      {
        name: 'Aluminium at 70 °C within a 5% drop budget', tolerance: 1e-10,
        inputs: { materialCode: 1, oneWayLengthM: 5, conductorAreaMm2: 5, currentA: 10, systemVoltage: 24, conductorTemperatureC: 70, maxDropPercent: 5 },
        expected: { roundTripResistance: 0.06790878, voltageDrop: 0.6790878, dropPercent: 2.8295325, deliveredVoltage: 23.3209122, cableLoss: 6.790878, minimumArea: 2.8295325, dropCheck: 'Pass' },
      },
      {
        name: 'Copper at −30 °C with a reduced loop resistance', tolerance: 1e-10,
        inputs: { materialCode: 0, oneWayLengthM: 5, conductorAreaMm2: 5, currentA: 10, systemVoltage: 24, conductorTemperatureC: -30, maxDropPercent: 5 },
        expected: { roundTripResistance: 0.02770468, voltageDrop: 0.2770468, dropPercent: 1.154361666666667, deliveredVoltage: 23.7229532, cableLoss: 2.770468, minimumArea: 1.154361666666667, dropCheck: 'Pass' },
      },
    ],
  },
  {
    ...initialVersion, slug: 'regulator-thermal-designer',
    source: 'Texas Instruments, Linear Voltage Regulators and Thermal Management',
    sourceUrl: 'https://www.ti.com/lit/an/slva118a/slva118a.pdf',
    limits: 'Steady state with an effective junction-to-ambient resistance. The linear case ignores quiescent current.',
    units: { powerLoss: 'W', efficiency: '%', junctionTemperature: '°C', thermalMargin: '°C', requiredThermalResistance: '°C/W', inputPower: 'W' },
    cases: [
      {
        name: 'A linear regulator operating five degrees over its limit', tolerance: 1e-10,
        inputs: { topologyCode: 0, inputVoltage: 12, outputVoltage: 5, outputCurrentA: 0.5, buckEfficiencyPercent: 90, ambientTemperatureC: 25, thetaJaCPerW: 30, maxJunctionTemperatureC: 125 },
        expected: { powerLoss: 3.5, efficiency: 41.666666666666664, junctionTemperature: 130, thermalMargin: -5, requiredThermalResistance: 28.571428571428573, inputPower: 6, thermalCheck: 'Over limit' },
      },
      {
        name: 'Buck conversion at 80% efficiency', tolerance: 1e-10,
        inputs: { topologyCode: 1, inputVoltage: 12, outputVoltage: 5, outputCurrentA: 2, buckEfficiencyPercent: 80, ambientTemperatureC: 30, thetaJaCPerW: 20, maxJunctionTemperatureC: 130 },
        expected: { powerLoss: 2.5, efficiency: 80, junctionTemperature: 80, thermalMargin: 50, requiredThermalResistance: 40, inputPower: 12.5, thermalCheck: 'Pass' },
      },
      {
        name: 'Linear regulator exactly at the nominal temperature limit', tolerance: 1e-10,
        inputs: { topologyCode: 0, inputVoltage: 10, outputVoltage: 5, outputCurrentA: 1, buckEfficiencyPercent: 90, ambientTemperatureC: 25, thetaJaCPerW: 20, maxJunctionTemperatureC: 125 },
        expected: { powerLoss: 5, efficiency: 50, junctionTemperature: 125, thermalMargin: 0, requiredThermalResistance: 20, inputPower: 10, thermalCheck: 'Pass' },
      },
    ],
  },
  {
    ...initialVersion, slug: 'op-amp-gain-checker',
    source: 'All About Circuits, Non-inverting Amplifier',
    sourceUrl: 'https://www.allaboutcircuits.com/textbook/experiments/chpt-6/noninverting-amplifier/',
    limits: 'Single-pole gain-bandwidth estimate and sinusoidal slew requirement. Load-dependent output swing requires device data.',
    units: { signalGain: 'V/V', outputPeak: 'V', outputRange: 'V', noiseGain: 'V/V', bandwidth: 'kHz', slewRate: 'V/µs', outputHeadroom: 'V' },
    cases: [
      {
        name: 'Non-inverting gain of five around a 2.5 V bias', tolerance: 1e-10,
        inputs: {
          modeCode: 0, inputPeakVoltage: 0.4, referenceVoltage: 2.5, inputResistanceKohm: 10, feedbackResistanceKohm: 40,
          supplyLowVoltage: 0, supplyHighVoltage: 5, commonModeLowVoltage: 0.1, commonModeHighVoltage: 4.9,
          outputSwingLowVoltage: 0.1, outputSwingHighVoltage: 4.8, gainBandwidthMhz: 10, signalFrequencyKhz: 100, slewRateVPerUs: 2,
        },
        expected: { signalGain: 5, outputPeak: 2, outputRange: '0.5 to 4.5', noiseGain: 5, bandwidth: 2000, slewRate: 1.2566370614359172, outputHeadroom: 0.3, checks: 'Pass' },
      },
      {
        name: 'Inverting signal gain differs from noise gain', tolerance: 1e-10,
        inputs: {
          modeCode: 1, inputPeakVoltage: 0.5, referenceVoltage: 0, inputResistanceKohm: 10, feedbackResistanceKohm: 20,
          supplyLowVoltage: -5, supplyHighVoltage: 5, commonModeLowVoltage: -1, commonModeHighVoltage: 1, outputSwingLowVoltage: -4,
          outputSwingHighVoltage: 4, gainBandwidthMhz: 3, signalFrequencyKhz: 10, slewRateVPerUs: 1,
        },
        expected: { signalGain: -2, outputPeak: 1, outputRange: '-1 to 1', noiseGain: 3, bandwidth: 1000, slewRate: 0.06283185307179587, outputHeadroom: 3, checks: 'Pass' },
      },
      {
        name: 'Output clips while the input stays in common mode', tolerance: 1e-10,
        inputs: {
          modeCode: 0, inputPeakVoltage: 1, referenceVoltage: 2.5, inputResistanceKohm: 10, feedbackResistanceKohm: 20,
          supplyLowVoltage: 0, supplyHighVoltage: 5, commonModeLowVoltage: 0.25, commonModeHighVoltage: 4.75,
          outputSwingLowVoltage: 0.25, outputSwingHighVoltage: 4.75, gainBandwidthMhz: 6, signalFrequencyKhz: 50, slewRateVPerUs: 2,
        },
        expected: { signalGain: 3, outputPeak: 3, outputRange: '-0.5 to 5.5', noiseGain: 3, bandwidth: 2000, slewRate: 0.9424777960769379, outputHeadroom: -0.75, checks: '1 warning' },
      },
      {
        name: 'Inverting stage limited by both bandwidth and slew', tolerance: 1e-10,
        inputs: {
          modeCode: 1, inputPeakVoltage: 0.25, referenceVoltage: 0, inputResistanceKohm: 10, feedbackResistanceKohm: 40,
          supplyLowVoltage: -5, supplyHighVoltage: 5, commonModeLowVoltage: -1, commonModeHighVoltage: 1, outputSwingLowVoltage: -4,
          outputSwingHighVoltage: 4, gainBandwidthMhz: 1, signalFrequencyKhz: 500, slewRateVPerUs: 0.1,
        },
        expected: { signalGain: -4, outputPeak: 1, outputRange: '-1 to 1', noiseGain: 5, bandwidth: 200, slewRate: 3.141592653589793, outputHeadroom: 3, checks: '2 warnings' },
      },
    ],
  },
  ...electricalFixtures,
];
