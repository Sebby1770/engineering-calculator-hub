/** SI definitions and customary factors from NIST SP 811, Appendix B. */
interface Unit {
  symbol: string;
  name: string;
  scale: number;
  reference: number;
  minimum?: number;
}

function unit(symbol: string, name: string, scale: number, reference = 0, minimum?: number): Unit {
  return { symbol, name, scale, reference, minimum };
}

const inch = 0.0254;
const foot = 12 * inch;
const pound = 0.45359237;
const poundForce = pound * 9.80665;
const usGallon = 231 * inch ** 3;
const imperialGallon = 0.00454609;

export const unitGroups: Record<string, Unit[]> = {
  Pressure: [
    unit('bar', 'Bar', 100000), unit('kPa', 'Kilopascal', 1000), unit('Pa', 'Pascal', 1),
    unit('MPa', 'Megapascal', 1e6), unit('GPa', 'Gigapascal', 1e9),
    unit('psi', 'Pound-force per square inch', poundForce / inch ** 2),
    unit('atm', 'Standard atmosphere', 101325),
  ],
  Length: [
    unit('in', 'Inch', inch), unit('mm', 'Millimetre', 0.001), unit('µm', 'Micrometre', 1e-6),
    unit('cm', 'Centimetre', 0.01), unit('m', 'Metre', 1), unit('km', 'Kilometre', 1000),
    unit('ft', 'Foot', foot), unit('yd', 'Yard', 3 * foot), unit('mi', 'Mile', 5280 * foot),
  ],
  Area: [
    unit('ft²', 'Square foot', foot ** 2), unit('m²', 'Square metre', 1), unit('mm²', 'Square millimetre', 1e-6),
    unit('cm²', 'Square centimetre', 1e-4), unit('in²', 'Square inch', inch ** 2), unit('ha', 'Hectare', 10000),
  ],
  Volume: [
    unit('L', 'Litre', 0.001), unit('m³', 'Cubic metre', 1), unit('mL', 'Millilitre', 1e-6),
    unit('in³', 'Cubic inch', inch ** 3), unit('ft³', 'Cubic foot', foot ** 3),
    unit('US gal', 'US liquid gallon', usGallon), unit('imp gal', 'Imperial gallon', imperialGallon),
  ],
  Mass: [
    unit('lb', 'Pound', pound), unit('kg', 'Kilogram', 1), unit('g', 'Gram', 0.001),
    unit('t', 'Metric tonne', 1000), unit('oz', 'Ounce', pound / 16),
  ],
  Force: [
    unit('lbf', 'Pound-force', poundForce), unit('N', 'Newton', 1),
    unit('kN', 'Kilonewton', 1000), unit('kgf', 'Kilogram-force', 9.80665),
  ],
  Torque: [
    unit('lbf·ft', 'Pound-force foot', poundForce * foot), unit('N·m', 'Newton metre', 1),
    unit('N·mm', 'Newton millimetre', 0.001), unit('lbf·in', 'Pound-force inch', poundForce * inch),
  ],
  Speed: [
    unit('km/h', 'Kilometre per hour', 1 / 3.6), unit('m/s', 'Metre per second', 1),
    unit('mph', 'Mile per hour', 5280 * foot / 3600), unit('ft/s', 'Foot per second', foot),
    unit('kn', 'Knot', 1852 / 3600),
  ],
  'Volume flow': [
    unit('L/min', 'Litre per minute', 0.001 / 60), unit('m³/s', 'Cubic metre per second', 1),
    unit('L/s', 'Litre per second', 0.001), unit('m³/h', 'Cubic metre per hour', 1 / 3600),
    unit('US gpm', 'US liquid gallon per minute', usGallon / 60), unit('cfm', 'Cubic foot per minute', foot ** 3 / 60),
  ],
  Energy: [
    unit('kWh', 'Kilowatt-hour', 3.6e6), unit('MJ', 'Megajoule', 1e6),
    unit('kJ', 'Kilojoule', 1000), unit('J', 'Joule', 1), unit('Wh', 'Watt-hour', 3600),
    unit('ft·lbf', 'Foot pound-force', foot * poundForce),
  ],
  Power: [
    unit('hp', 'Mechanical horsepower', 550 * foot * poundForce), unit('kW', 'Kilowatt', 1000),
    unit('W', 'Watt', 1), unit('MW', 'Megawatt', 1e6),
  ],
  Temperature: [
    unit('°C', 'Celsius', 1.8, 0, -273.15), unit('°F', 'Fahrenheit', 1, 32, -459.67),
    unit('K', 'Kelvin', 1.8, 273.15, 0),
  ],
  'Temperature difference': [
    unit('Δ°C', 'Celsius interval', 1.8), unit('Δ°F', 'Fahrenheit interval', 1),
    unit('ΔK', 'Kelvin interval', 1.8),
  ],
};

export interface ConversionInputs {
  quantity: string;
  from: string;
  to: string;
  value: string;
}

export function defaultConversion(quantity = 'Pressure'): ConversionInputs {
  const [from, to] = unitGroups[quantity];
  return { quantity, from: from.symbol, to: to.symbol, value: '1' };
}

export function readConversion(params: URLSearchParams): ConversionInputs {
  const quantity = params.get('quantity') || '';
  if (!Object.hasOwn(unitGroups, quantity)) return defaultConversion();
  const defaults = defaultConversion(quantity);
  const units = unitGroups[quantity];
  const from = units.find((option) => option.symbol === params.get('from'));
  const to = units.find((option) => option.symbol === params.get('to'));
  return {
    quantity,
    from: from?.symbol ?? defaults.from,
    to: to?.symbol ?? defaults.to,
    value: (params.get('value') ?? defaults.value).slice(0, 100),
  };
}

export function formatConversion(value: number) {
  // Remove binary floating-point noise while retaining small engineering values.
  return String(Number(value.toPrecision(12)));
}

export function convertUnits(inputs: ConversionInputs) {
  const units = Object.hasOwn(unitGroups, inputs.quantity) ? unitGroups[inputs.quantity] : [];
  const from = units.find((option) => option.symbol === inputs.from);
  const to = units.find((option) => option.symbol === inputs.to);
  if (!from || !to) throw new Error('Select two units for the same quantity.');

  const raw = inputs.value.trim();
  const value = Number(raw);
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) || !Number.isFinite(value)) {
    throw new Error('Enter a finite number, such as 2.5 or 1e-3.');
  }
  if (value === 0 && /[1-9]/.test(raw.split(/e/i)[0])) {
    throw new Error('This value is too small to represent.');
  }
  if (from.minimum !== undefined && value < from.minimum) {
    throw new Error(`Enter a temperature at or above absolute zero (${from.minimum} ${from.symbol}).`);
  }

  const ratio = from.scale / to.scale;
  let result = value;
  if (from !== to) {
    result = (value - from.reference) * ratio + to.reference;
    if (value === from.minimum && to.minimum !== undefined) result = to.minimum;
  }
  if (!Number.isFinite(result)) throw new Error('The converted value exceeds the supported number range.');
  if (result === 0 && value !== 0 && from.minimum === undefined) {
    throw new Error('The converted value is too small to represent.');
  }

  let equation = from.reference === 0 ? raw : `(${raw} − ${from.reference})`;
  equation += ` × ${formatConversion(ratio)}`;
  if (to.reference !== 0) equation += ` + ${to.reference}`;
  const display = formatConversion(result);
  const summary = `${raw} ${from.symbol} → ${display} ${to.symbol}`;
  const step = `${equation} ≈ ${display} ${to.symbol}`;

  return { result, display, step, evidence: {
    summary, calculatorVersion: '1.0',
    inputs: [
      { id: 'quantity', label: 'Quantity', value: inputs.quantity },
      { id: 'value', label: 'Input value', value: raw, unit: from.symbol },
      { id: 'from', label: 'From unit', value: from.name, reopenValue: from.symbol },
      { id: 'to', label: 'To unit', value: to.name, reopenValue: to.symbol },
    ],
    outputs: [{ label: 'Converted value', value: String(result), unit: to.symbol }],
    steps: [{ label: 'Unit conversion', value: step }],
  } };
}
