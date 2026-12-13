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
  limits: string;
  units: Record<string, string>;
  cases: FormulaCase[];
}

const initialVersion = { equationVersion: '1.0.0', ruleVersion: '1.0.0', checkedOn: '2026-12-06' };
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
    ],
  },
  {
    ...initialVersion, slug: 'shaft-torsion-calculator',
    source: 'Engineering Library, Shaft Analysis',
    sourceUrl: 'https://engineeringlibrary.org/reference/shaft-analysis-air-force-stress-manual',
    limits: 'Solid circular shaft under elastic torsion, with constant torque and no local stress concentration.',
    units: { shearStress: 'MPa', polarMoment: 'm⁴', twistRad: 'rad', twistDeg: '°' },
    cases: [{
      name: '100 N·m on a 30 mm diameter shaft', tolerance: 1e-10,
      inputs: { torqueNm: 100, diameterMm: 30, lengthM: 0.8, shearModulusGpa: 80 },
      expected: { shearStress: 18.86280807015056, polarMoment: 7.952156404399163e-8, twistRad: 0.012575205380100372, twistDeg: 0.7205061947899576 },
    }],
  },
  {
    ...initialVersion, slug: 'helical-spring-calculator',
    source: 'RoyMech, Helical Spring Design',
    sourceUrl: 'https://www.roymech.co.uk/Useful_Tables/Springs/Springs_helical.html',
    limits: 'Round wire and an axial load. The Wahl correction covers curvature and direct shear. Fatigue and coil contact are excluded.',
    units: { shearStress: 'MPa', springRate: 'N/m', deflection: 'm' },
    cases: [{
      name: 'Eight active coils with a spring index of six', tolerance: 1e-10,
      inputs: { loadN: 100, wireDiameterMm: 3, meanDiameterMm: 18, activeCoils: 8, shearModulusGpa: 80 },
      expected: { springIndex: 6, wahlFactor: 1.2525, shearStress: 212.63100397077218, springRate: 17361.11111111111, deflection: 0.00576 },
    }],
  },
  {
    ...initialVersion, slug: 'manning-flow-calculator',
    source: 'FHWA, Urban Drainage Design Manual, HEC-22', sourceUrl: drainage,
    limits: 'Uniform open-channel flow with rectangular wetted area and prescribed roughness in SI units.',
    units: { discharge: 'm³/s', flowArea: 'm²', hydraulicRadius: 'm', velocity: 'm/s' },
    cases: [{
      name: 'Hydraulic radius of exactly one metre', tolerance: 1e-10,
      inputs: { widthM: 4, depthM: 2, slope: 0.0004, roughnessN: 0.02 },
      expected: { discharge: 8, flowArea: 8, hydraulicRadius: 1, velocity: 1 },
    }],
  },
  {
    ...initialVersion, slug: 'euler-buckling-calculator',
    source: 'Engineering Library, Analysis of Simple Columns',
    sourceUrl: 'https://engineeringlibrary.org/reference/simple-column-analysis-air-force-stress-manual',
    limits: 'Ideal elastic buckling of an initially straight, slender column. Check the proportional limit separately.',
    units: { criticalLoad: 'N', criticalStress: 'MPa', effectiveLength: 'm' },
    cases: [{
      name: 'Pinned ends and slenderness ratio 200', tolerance: 1e-10,
      inputs: { youngsModulusGpa: 200, secondMomentM4: 1e-7, lengthM: 2, kFactor: 1, areaM2: 0.001 },
      expected: { criticalLoad: 49348.02200544679, criticalStress: 49.34802200544679, effectiveLength: 2, slenderness: 200 },
    }],
  },
  {
    ...initialVersion, slug: 'rational-runoff-calculator',
    source: 'FHWA, Urban Drainage Design Manual, HEC-22', sourceUrl: drainage,
    limits: 'Small catchment with uniform design rainfall and a constant runoff coefficient. Produces peak flow only.',
    units: { peakDischarge: 'm³/s', intensity: 'mm/h', catchmentArea: 'ha' },
    cases: [{
      name: 'Half of 36 mm/h over ten hectares', tolerance: 1e-10,
      inputs: { runoffCoefficient: 0.5, intensityMmPerHour: 36, areaHectares: 10 },
      expected: { peakDischarge: 0.5, runoffCoefficient: 0.5, intensity: 36, catchmentArea: 10 },
    }],
  },
  {
    ...initialVersion, slug: 'section-modulus-calculator',
    source: 'MechaniCalc, Beam Stress and Deflection',
    sourceUrl: 'https://mechanicalc.com/reference/beam-analysis',
    limits: 'Solid rectangular section in elastic bending about the centroidal axis parallel to its width.',
    units: { secondMoment: 'm⁴', sectionModulus: 'm³', bendingStress: 'MPa' },
    cases: [{
      name: 'Rectangular section, 100 mm by 200 mm', tolerance: 1e-10,
      inputs: { widthM: 0.1, heightM: 0.2, momentNm: 8000 },
      expected: { secondMoment: 0.00006666666666666667, sectionModulus: 0.0006666666666666666, bendingStress: 12 },
    }],
  },
  {
    ...initialVersion, slug: 'ideal-gas-calculator',
    source: 'OpenStax College Physics, The Ideal Gas Law',
    sourceUrl: 'https://openstax.org/books/college-physics/pages/13-3-the-ideal-gas-law',
    limits: 'Absolute pressure and temperature for an ideal gas. Uses a molar gas constant of 8.314462618 J/(mol·K).',
    units: { pressure: 'Pa', volume: 'm³', amount: 'mol', temperature: 'K' },
    cases: [{
      name: 'One mole at 300 K in 30 litres', tolerance: 1e-10,
      inputs: { solveCode: 0, pressurePa: 0, volumeM3: 0.03, amountMol: 1, temperatureK: 300 },
      expected: { pressure: 83144.62618, volume: 0.03, amount: 1, temperature: 300 },
    }],
  },
  {
    ...initialVersion, slug: 'bernoulli-calculator',
    source: 'OpenStax College Physics, Bernoulli’s Equation',
    sourceUrl: 'https://openstax.org/books/college-physics/pages/12-2-bernoullis-equation',
    limits: 'Steady incompressible flow along a streamline. Ignores losses and external work.',
    units: { velocity: 'm/s', specificEnergy: 'J/kg', velocityHead: 'J/kg' },
    cases: [{
      name: 'Equal elevations with a 4 kPa pressure drop', tolerance: 1e-10,
      inputs: { pressure1Pa: 104000, pressure2Pa: 100000, elevation1M: 0, elevation2M: 0, velocity1Ms: 1, densityKgM3: 1000 },
      expected: { velocity: 3, specificEnergy: 104.5, velocityHead: 0.5 },
    }],
  },
  {
    ...initialVersion, slug: 'darcy-weisbach-calculator',
    source: 'DOE Fundamentals Handbook, Head Loss', sourceUrl: flow,
    limits: 'Straight pipe with a supplied Darcy friction factor. Excludes fittings and elevation changes.',
    units: { headLoss: 'm', pressureDrop: 'Pa', pressureDropKpa: 'kPa' },
    cases: [{
      name: 'A thousand pipe diameters at 2 m/s', tolerance: 1e-10,
      inputs: { frictionFactor: 0.02, lengthM: 50, diameterM: 0.05, velocityMs: 2, densityKgM3: 1000 },
      expected: { headLoss: 4.078864851911713, pressureDrop: 40000, pressureDropKpa: 40 },
    }],
  },
  {
    ...initialVersion, slug: 'carnot-efficiency-calculator',
    source: 'OpenStax University Physics, The Carnot Cycle',
    sourceUrl: 'https://openstax.org/books/university-physics-volume-2/pages/4-5-the-carnot-cycle',
    limits: 'Upper bound for a reversible heat engine between two constant temperatures above absolute zero.',
    units: { efficiency: '%', hotTemperature: 'K', coldTemperature: 'K' },
    cases: [{
      name: 'Absolute temperatures in a two-to-one ratio', tolerance: 1e-10,
      inputs: { hotTemperatureC: 326.85, coldTemperatureC: 26.85 },
      expected: { efficiency: 50, efficiencyRatio: 0.5, hotTemperature: 600, coldTemperature: 300 },
    }],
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
    ],
  },
  {
    ...initialVersion, slug: 'reynolds-number-calculator',
    source: 'DOE Fundamentals Handbook, Head Loss', sourceUrl: flow,
    limits: 'Internal pipe flow with constant properties. Uses indicative transition bounds of 2,300 and 4,000.',
    units: { kinematicViscosity: 'm²/s' },
    cases: [{
      name: '50 mm pipe carrying water at 2 m/s', tolerance: 1e-10,
      inputs: { densityKgM3: 1000, velocityMs: 2, diameterM: 0.05, dynamicViscosityPaS: 0.001 },
      expected: { reynoldsNumber: 100000, flowRegime: 'turbulent', kinematicViscosity: 1e-6 },
    }],
  },
  {
    ...initialVersion, slug: 'solution-dilution-calculator',
    source: 'OpenStax Chemistry, Molarity',
    sourceUrl: 'https://openstax.org/books/chemistry-atoms-first-2e/pages/6-3-molarity',
    limits: 'Conserved solute with a single consistent volume scale and concentration scale. Values have no assumed unit.',
    units: {},
    cases: [{
      name: 'Fourfold decrease in concentration', tolerance: 1e-10,
      inputs: { solveCode: 3, concentration1: 2, volume1: 0.5, concentration2: 0.5, volume2: 0 },
      expected: { concentration1: 2, volume1: 0.5, concentration2: 0.5, volume2: 2 },
    }],
  },
  {
    ...initialVersion, slug: 'thermal-expansion-calculator',
    source: 'OpenStax College Physics, Thermal Expansion of Solids and Liquids',
    sourceUrl: 'https://openstax.org/books/college-physics/pages/13-2-thermal-expansion-of-solids-and-liquids',
    limits: 'Free expansion under a uniform temperature change with a constant linear coefficient.',
    units: { lengthChange: 'm', finalLength: 'm' },
    cases: [{
      name: 'A 10 m length cooled by 50 K', tolerance: 1e-10,
      inputs: { alphaPerK: 0.000012, lengthM: 10, deltaTK: -50 },
      expected: { lengthChange: -0.006, finalLength: 9.994, thermalStrain: -0.0006 },
    }],
  },
  {
    ...initialVersion, slug: 'stress-strain-calculator',
    source: 'OpenStax University Physics, Stress, Strain and Elastic Modulus',
    sourceUrl: 'https://openstax.org/books/university-physics-volume-1/pages/12-3-stress-strain-and-elastic-modulus',
    limits: 'Uniform axial tensile loading using original dimensions. Modulus assumes linear elastic behaviour.',
    units: { stress: 'MPa', elasticModulus: 'GPa' },
    cases: [{
      name: 'Tension at one fifth of the specified yield stress', tolerance: 1e-10,
      inputs: { forceN: 50000, areaM2: 0.001, elongationM: 0.00025, lengthM: 1, yieldStressPa: 250000000 },
      expected: { stress: 50, strain: 0.00025, elasticModulus: 200, safetyFactor: 5 },
    }],
  },
  {
    ...initialVersion, slug: 'pump-power-calculator',
    source: 'US Department of Energy, Improving Pumping System Performance',
    sourceUrl: 'https://www.energy.gov/sites/default/files/2014/05/f16/pump.pdf#page=113',
    limits: 'Steady flow, specified total head, constant density and efficiency. Excludes changing operating points.',
    units: { hydraulicPower: 'kW', shaftPower: 'kW', massFlow: 'kg/s' },
    cases: [{
      name: '50 litres per second through 20 m of head', tolerance: 1e-10,
      inputs: { densityKgM3: 1000, flowM3s: 0.05, headM: 20, efficiencyPercent: 80 },
      expected: { hydraulicPower: 9.80665, shaftPower: 12.2583125, massFlow: 50 },
    }],
  },
  {
    ...initialVersion, slug: 'principal-stress-calculator',
    source: 'University of Illinois Mechanics Reference, Stress Transformation',
    sourceUrl: 'https://www.mechref.org/sol/stress_transformation/',
    limits: 'In-plane stresses with tension positive. Out-of-plane stress is excluded from ranking.',
    units: { principalStress1: 'MPa', principalStress2: 'MPa', maximumShear: 'MPa', principalAngle: '°' },
    cases: [{
      name: 'Pure shear of 30 MPa', tolerance: 1e-10,
      inputs: { sigmaXPa: 0, sigmaYPa: 0, tauXyPa: 30000000 },
      expected: { principalStress1: 30, principalStress2: -30, maximumShear: 30, principalAngle: 45 },
    }],
  },
  {
    ...initialVersion, slug: 'convection-heat-transfer-calculator',
    source: 'DOE Fundamentals Handbook, Convection Heat Transfer', sourceUrl: convection,
    limits: 'Constant film coefficient and uniform surface temperature. Radiation and conduction are separate heat paths.',
    units: { heatRate: 'W', heatFlux: 'W/m²' },
    cases: [{
      name: 'Two square metres at 40 K above the fluid', tolerance: 1e-10,
      inputs: { hWm2k: 25, areaM2: 2, deltaTK: 40 },
      expected: { heatRate: 2000, heatFlux: 1000 },
    }],
  },
  {
    ...initialVersion, slug: 'led-resistor-designer',
    source: 'All About Circuits, Series LED Resistor',
    sourceUrl: 'https://www.allaboutcircuits.com/tools/led-resistor-calculator/',
    limits: 'Fixed forward voltages at nominal current. Selects the next suitable E24 value and allows twice the nominal resistor loss.',
    units: { recommendedResistance: 'Ω', expectedCurrent: 'mA', resistorPower: 'W', powerRating: 'W' },
    cases: [{
      name: 'Three 2 V LEDs with a 6 V resistor drop', tolerance: 1e-10,
      inputs: { supplyVoltage: 12, forwardVoltage: 2, ledCount: 3, targetCurrentMa: 20 },
      expected: { recommendedResistance: 300, expectedCurrent: 20, resistorPower: 0.12, powerRating: 0.25 },
    }],
  },
  {
    ...initialVersion, slug: 'pcb-trace-voltage-drop-calculator',
    source: 'OpenStax University Physics, Resistivity and Resistance', sourceUrl: resistivity,
    limits: 'Uniform copper section at 20 °C with resistivity 1.724 × 10⁻⁸ Ω·m. No vias or self-heating.',
    units: { traceResistance: 'Ω', voltageDrop: 'V', copperLoss: 'W', currentDensity: 'A/mm²' },
    cases: [{
      name: 'A 100 mm copper trace with a 0.05 mm² cross-section', tolerance: 1e-10,
      inputs: { lengthMm: 100, widthMm: 1, thicknessUm: 50, currentA: 2 },
      expected: { traceResistance: 0.03448, voltageDrop: 0.06896, copperLoss: 0.13792, currentDensity: 40 },
    }],
  },
  {
    ...initialVersion, slug: 'series-rlc-resonance-calculator',
    source: 'All About Circuits, LC Resonant Frequency',
    sourceUrl: 'https://www.allaboutcircuits.com/tools/lc-resonance-calculator/',
    limits: 'Ideal lumped elements in series with total loss represented by the specified resistance.',
    units: { resonantFrequency: 'Hz', angularFrequency: 'rad/s', bandwidth: 'Hz' },
    cases: [{
      name: '10 mH and 1 µF with quality factor 10', tolerance: 1e-10,
      inputs: { resistanceOhm: 10, inductanceMh: 10, capacitanceNf: 1000 },
      expected: { resonantFrequency: 1591.5494309189535, angularFrequency: 10000, qualityFactor: 10, bandwidth: 159.15494309189535 },
    }],
  },
  {
    ...initialVersion, slug: 'three-phase-power-calculator',
    source: 'Electrical Installation Guide, Definition of Reactive Power',
    sourceUrl: 'https://www.electrical-installation.org/enwiki/Definition_of_reactive_power',
    limits: 'Balanced sinusoidal load with RMS line voltage and current. Reactive power is reported as a magnitude.',
    units: { inputPower: 'kW', apparentPower: 'kVA', reactivePower: 'kVAr', outputPower: 'kW' },
    cases: [{
      name: '400 V line voltage, power factor 0.8 and 90% efficiency', tolerance: 1e-10,
      inputs: { lineVoltage: 400, lineCurrent: 20, powerFactor: 0.8, efficiencyPercent: 90 },
      expected: { inputPower: 11.085125168440815, apparentPower: 13.856406460551018, reactivePower: 8.31384387633061, outputPower: 9.976612651596733 },
    }],
  },
  {
    ...initialVersion, slug: 'battery-runtime-calculator',
    source: 'US Department of Energy, Electrical Systems Reference Guide',
    sourceUrl: 'https://www.energy.gov/sites/prod/files/2013/10/f4/QSR-ElectricalSafetySystems.pdf#page=210',
    limits: 'Constant load at nominal voltage. Capacity derating and conversion losses are fixed fractions.',
    units: { runtime: 'h', usableEnergy: 'Wh', nameplateEnergy: 'Wh', batteryCurrent: 'A' },
    cases: [{
      name: 'A 1200 Wh battery with 540 Wh delivered to a 54 W load', tolerance: 1e-10,
      inputs: { capacityAh: 100, nominalVoltage: 12, loadWatts: 54, efficiencyPercent: 90, usablePercent: 50 },
      expected: { runtime: 10, usableEnergy: 540, nameplateEnergy: 1200, batteryCurrent: 5 },
    }],
  },
  {
    ...initialVersion, slug: 'adc-resolution-calculator',
    source: 'Analog Devices, The Essential Guide to Data Conversion',
    sourceUrl: 'https://www.analog.com/media/en/technical-documentation/technical-articles/adi-data-conversion.pdf',
    limits: 'Ideal unipolar converter with nearest-code rounding, bounded at the maximum code. Excludes analogue errors.',
    units: { lsbSize: 'mV', quantizationError: 'mV' },
    cases: [{
      name: 'A 1 mV step with top-code saturation', tolerance: 1e-10,
      inputs: { bits: 12, referenceVoltage: 4.096, inputVoltage: 4.096 },
      expected: { lsbSize: 1, digitalCode: '4095 / 4095', hexCode: '0xFFF', quantizationError: -1 },
    }],
  },
  {
    ...initialVersion, slug: 'rc-low-pass-filter-designer',
    source: 'All About Circuits, Passive RC Filters',
    sourceUrl: 'https://www.allaboutcircuits.com/technical-articles/low-pass-filter-tutorial-basics-passive-RC-filter',
    limits: 'Single-pole, unloaded RC network driven by an ideal voltage source. Rise time uses 2.2 time constants.',
    units: { cutoffFrequency: 'Hz', attenuation: 'dB', phase: '°', riseTime: 's' },
    cases: [{
      name: 'A 1 ms time constant evaluated at cutoff', tolerance: 1e-10,
      inputs: { resistanceKohm: 10, capacitanceNf: 100, signalFrequencyHz: 159.15494309189535 },
      expected: { cutoffFrequency: 159.15494309189535, gain: 0.7071067811865476, attenuation: -3.010299956639812, phase: -45, riseTime: 0.0022 },
    }],
  },
  {
    ...initialVersion, slug: 'dc-wire-voltage-drop-designer',
    source: 'OpenStax University Physics, Resistivity and Resistance', sourceUrl: resistivity,
    limits: 'Uniform copper or aluminium supply and return conductors. The voltage criterion excludes cable heating and ampacity.',
    units: { roundTripResistance: 'Ω', voltageDrop: 'V', dropPercent: '%', deliveredVoltage: 'V', cableLoss: 'W', minimumArea: 'mm²' },
    cases: [{
      name: 'A 20 m copper loop exceeding its 3% target', tolerance: 1e-10,
      inputs: { materialCode: 0, oneWayLengthM: 10, conductorAreaMm2: 2.5, currentA: 10, systemVoltage: 12, conductorTemperatureC: 20, maxDropPercent: 3 },
      expected: { roundTripResistance: 0.13792, voltageDrop: 1.3792, dropPercent: 11.493333333333334, deliveredVoltage: 10.6208, cableLoss: 13.792, minimumArea: 9.577777777777778, dropCheck: 'Review' },
    }],
  },
  {
    ...initialVersion, slug: 'regulator-thermal-designer',
    source: 'Texas Instruments, Linear Voltage Regulators and Thermal Management',
    sourceUrl: 'https://www.ti.com/lit/an/slva118a/slva118a.pdf',
    limits: 'Steady state with an effective junction-to-ambient resistance. The linear case ignores quiescent current.',
    units: { powerLoss: 'W', efficiency: '%', junctionTemperature: '°C', thermalMargin: '°C', requiredThermalResistance: '°C/W', inputPower: 'W' },
    cases: [{
      name: 'A linear regulator operating five degrees over its limit', tolerance: 1e-10,
      inputs: { topologyCode: 0, inputVoltage: 12, outputVoltage: 5, outputCurrentA: 0.5, buckEfficiencyPercent: 90, ambientTemperatureC: 25, thetaJaCPerW: 30, maxJunctionTemperatureC: 125 },
      expected: { powerLoss: 3.5, efficiency: 41.666666666666664, junctionTemperature: 130, thermalMargin: -5, requiredThermalResistance: 28.571428571428573, inputPower: 6, thermalCheck: 'Over limit' },
    }],
  },
  {
    ...initialVersion, slug: 'op-amp-gain-checker',
    source: 'All About Circuits, Non-inverting Amplifier',
    sourceUrl: 'https://www.allaboutcircuits.com/textbook/experiments/chpt-6/noninverting-amplifier/',
    limits: 'Single-pole gain-bandwidth estimate and sinusoidal slew requirement. Load-dependent output swing requires device data.',
    units: { signalGain: 'V/V', outputPeak: 'V', outputRange: 'V', noiseGain: 'V/V', bandwidth: 'kHz', slewRate: 'V/µs', outputHeadroom: 'V' },
    cases: [{
      name: 'Non-inverting gain of five around a 2.5 V bias', tolerance: 1e-10,
      inputs: {
        modeCode: 0, inputPeakVoltage: 0.4, referenceVoltage: 2.5, inputResistanceKohm: 10, feedbackResistanceKohm: 40,
        supplyLowVoltage: 0, supplyHighVoltage: 5, commonModeLowVoltage: 0.1, commonModeHighVoltage: 4.9,
        outputSwingLowVoltage: 0.1, outputSwingHighVoltage: 4.8, gainBandwidthMhz: 10, signalFrequencyKhz: 100, slewRateVPerUs: 2,
      },
      expected: { signalGain: 5, outputPeak: 2, outputRange: '0.5 to 4.5', noiseGain: 5, bandwidth: 2000, slewRate: 1.2566370614359172, outputHeadroom: 0.3, checks: 'Pass' },
    }],
  },
];
