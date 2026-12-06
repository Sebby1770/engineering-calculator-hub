import assert from 'node:assert/strict';
import test from 'node:test';
import { convertUnits, defaultConversion, readConversion, unitGroups } from '../src/lib/unitConversion.ts';
import { createReopenUrl } from '../src/lib/workspace.ts';

const referenceCases = [
  ['Pressure', 'psi', 'kPa', 1, 6.894757293168],
  ['Length', 'in', 'mm', 1, 25.4],
  ['Area', 'ft²', 'm²', 1, 0.09290304],
  ['Volume', 'US gal', 'L', 1, 3.785411784],
  ['Volume', 'imp gal', 'L', 1, 4.54609],
  ['Mass', 'lb', 'kg', 1, 0.45359237],
  ['Force', 'lbf', 'N', -1, -4.4482216152605],
  ['Torque', 'lbf·ft', 'N·m', 1, 1.3558179483314],
  ['Speed', 'km/h', 'm/s', 36, 10],
  ['Volume flow', 'US gpm', 'L/min', 1, 3.785411784],
  ['Energy', 'kWh', 'MJ', 1, 3.6],
  ['Power', 'hp', 'kW', 1, 0.7456998715823],
  ['Temperature', '°C', '°F', 100, 212],
  ['Temperature', '°F', '°C', 32, 0],
  ['Temperature', 'K', '°C', 273.15, 0],
  ['Temperature', '°C', '°F', -40, -40],
  ['Temperature', '°F', 'K', -459.67, 0],
  ['Temperature', 'K', '°F', 0, -459.67],
  ['Temperature difference', 'Δ°F', 'ΔK', -18, -10],
];

test('independent reference values for each quantity and absolute-zero boundaries', () => {
  for (const [quantity, from, to, value, expected] of referenceCases) {
    const conversion = convertUnits({ quantity, from, to, value: String(value) });
    assert.ok(Math.abs(expected - conversion.result) <= Math.max(1, Math.abs(expected)) * 1e-12, conversion.evidence.summary);
  }
});

test('unit pairs round-trip and support identity conversions', () => {
  for (const [quantity, units] of Object.entries(unitGroups)) {
    for (const from of units) {
      for (const to of units) {
        const forward = convertUnits({ quantity, from: from.symbol, to: to.symbol, value: '123.456' }).result;
        const back = convertUnits({ quantity, from: to.symbol, to: from.symbol, value: String(forward) }).result;
        assert.ok(Math.abs(back - 123.456) < 1e-11, `${from.symbol} → ${to.symbol}`);
      }
    }
  }
});

test('rejects invalid numeric inputs, mismatched dimensions and unphysical temperatures', () => {
  for (const value of ['', '   ', '1xx', 'Infinity', 'NaN', '0x10', '1e999', '1e-999']) {
    assert.throws(() => convertUnits({ ...defaultConversion(), value }));
  }
  assert.throws(() => convertUnits({ ...defaultConversion(), value: '1e308' }), /number range/);
  assert.throws(() => convertUnits({ quantity: 'Pressure', from: 'Pa', to: 'MPa', value: '5e-324' }), /too small/);
  assert.throws(() => convertUnits({ ...defaultConversion(), from: 'kg' }), /same quantity/);
  assert.throws(() => convertUnits({ ...defaultConversion('Temperature'), value: '-273.15001' }), /absolute zero/);
  assert.throws(() => convertUnits({ ...defaultConversion(), quantity: '__proto__' }), /same quantity/);
  assert.equal(convertUnits({ ...defaultConversion(), value: '1.2e-3' }).display, '0.12');
});

test('workspace reopen restores units, value and conversion result', () => {
  const inputs = { quantity: 'Temperature difference', from: 'Δ°F', to: 'Δ°C', value: '-1.8e1' };
  const { evidence } = convertUnits(inputs);
  const url = new URL(createReopenUrl({ calculatorSlug: 'engineering-unit-converter', ...evidence }), 'https://example.com');
  const restored = readConversion(url.searchParams);
  assert.deepEqual(restored, inputs);
  assert.deepEqual(convertUnits(restored).evidence.outputs, [{ label: 'Converted value', value: '-10', unit: 'Δ°C' }]);
  assert.equal(readConversion(new URLSearchParams('quantity=Length&from=bogus')).from, 'in');
  assert.deepEqual(readConversion(new URLSearchParams('quantity=constructor')), defaultConversion());
});
