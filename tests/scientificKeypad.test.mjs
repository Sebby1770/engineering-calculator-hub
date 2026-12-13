import assert from 'node:assert/strict';
import test from 'node:test';
import { appendKeypadEntry, calculateKeypad, formatKeypadResult } from '../src/lib/scientificKeypad.ts';

test('keypad supports normal precedence, constants and continued calculations in scientific notation', () => {
  assert.equal(calculateKeypad('1+3×(2+4)÷2', '=', 'deg'), 10);
  assert.equal(calculateKeypad('π÷2', 'sin', 'rad'), 1);
  assert.equal(calculateKeypad('ℯ', 'ln', 'deg'), 1);
  assert.equal(calculateKeypad('2ℯ-2', '=', 'deg'), 2 * Math.E - 2);
  assert.equal(calculateKeypad('1e-10×2', '=', 'deg'), 2e-10);
  assert.equal(calculateKeypad('30+60', 'sin', 'deg'), 1);
});

test('keypad rejects invalid and nonfinite results while preserving boundary cases', () => {
  assert.equal(calculateKeypad('0', 'fact', 'deg'), 1);
  assert.equal(calculateKeypad('5', 'fact', 'deg'), 120);
  assert.ok(Number.isFinite(calculateKeypad('170', 'fact', 'deg')));
  for (const [input, operation] of [['2+', '='], ['1÷0', '='], ['-1', 'sqrt'], ['90', 'tan'], ['171', 'fact'], ['2.2', 'fact']]) {
    assert.throws(() => calculateKeypad(input, operation, 'deg'));
  }
});

test('digits, constants and decimal points start a new entry after a result while operators continue it', () => {
  const result = String(calculateKeypad('2+3', '=', 'deg'));
  assert.equal(appendKeypadEntry(result, '4', true), '4');
  assert.equal(appendKeypadEntry(result, '.', true), '0.');
  assert.equal(appendKeypadEntry(result, 'π', true), 'π');
  assert.equal(appendKeypadEntry(result, 'ℯ', true), 'ℯ');
  assert.equal(appendKeypadEntry(result, '(', true), '(');
  assert.equal(appendKeypadEntry(result, '÷', true), '5÷');
  assert.equal(appendKeypadEntry('0', '×', false), '0×');
  assert.equal(appendKeypadEntry('0', '÷', false), '0÷');
  assert.equal(appendKeypadEntry('0', '.', false), '0.');
  assert.equal(appendKeypadEntry('5', '4', false), '54');
});

test('continued calculations preserve digits hidden by display rounding', () => {
  const third = calculateKeypad('1÷3', '=', 'deg');
  assert.equal(formatKeypadResult(third), '0.333333333333');
  const continued = appendKeypadEntry(String(third), '×', true);
  assert.equal(calculateKeypad(continued + '3', '=', 'deg'), 1);
  const small = calculateKeypad('1÷10000000000', '=', 'deg');
  assert.equal(calculateKeypad(appendKeypadEntry(String(small), '×', true) + '2', '=', 'deg'), 2e-10);
});

test('radian tangent rejects positive and negative multi-turn poles while retaining their neighbours', () => {
  for (const expression of ['π÷2', '-π÷2', '11×π÷2', '-11×π÷2']) {
    assert.throws(() => calculateKeypad(expression, 'tan', 'rad'), /undefined/);
    const angle = calculateKeypad(expression, '=', 'rad');
    assert.throws(() => calculateKeypad(String(angle), 'tan', 'rad'), /undefined/);
  }
  for (const angle of [Math.PI / 2 - Number.EPSILON, Math.PI / 2 + Number.EPSILON]) {
    assert.equal(calculateKeypad(String(angle), 'tan', 'rad'), Math.tan(angle));
  }
  assert.equal(calculateKeypad('89.99999999999', 'tan', 'deg'), Math.tan(89.99999999999 * (Math.PI / 180)));
});
