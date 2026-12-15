import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateRow, exampleRow } from '../src/lib/rowCapacity.ts';
import {
  bestFit, exportRackCsv, importRackCsv, rowFromLayout, selectedCount, withCount,
} from '../src/lib/rowPlanning.ts';

const layout = (plan) => plan.racks.map((rack) => Number(rack.upgraded)).join('');

test('preview layouts accept exactly eight flags and otherwise recover the default example', () => {
  for (const flags of ['00000000', '11111111', '10100101']) {
    assert.equal(layout(rowFromLayout(flags)), flags);
  }
  for (const invalid of [null, '', '0000000', '111111111', '1011011a', ' 00000000']) {
    assert.deepEqual(rowFromLayout(invalid), exampleRow());
  }
});

test('changing the count preserves prior selections first and keeps the original rack order', () => {
  const plan = rowFromLayout('00010101');
  const before = structuredClone(plan);
  assert.equal(selectedCount(plan), 3);
  assert.equal(layout(withCount(plan, 2)), '00010100');
  assert.equal(layout(withCount(plan, 5)), '11010101');
  assert.equal(selectedCount(withCount(plan, -1)), 0);
  assert.equal(selectedCount(withCount(plan, 35)), 8);
  assert.deepEqual(plan, before);
});

test('best fit requires positive local and shared reserves, breaking equal-cost ties by selection then order', () => {
  const plan = rowFromLayout('01010101');
  assert.equal(layout(bestFit(plan)), '01010100');
  assert.equal(layout(bestFit({ ...plan, airKw: 155 })), '01010101');
  assert.equal(layout(bestFit({ ...plan, airKw: 121 })), '00000000');
  assert.equal(bestFit({ ...plan, airKw: 120 }), null);
  assert.equal(bestFit({ ...plan, riseK: 0 }), null);
  plan.racks[1].airKw = 22.5;
  assert.equal(layout(bestFit(plan)), '00010101');
  plan.racks[1].airKw = 15;
  assert.equal(bestFit(plan), null);
});

function mixedRow() {
  return {
    ...exampleRow(), minCapturePct: 50, maxCapturePct: 50, cpKjKgK: 1, riseK: 1, waterKgS: 100, airKw: 85,
    racks: [
      [70, 60, 50, 31], // A reduction is required to keep air reserve.
      [30, 90, 45, 50], // The upgrade would reach the local flow limit.
      [50, 50, 50, 50], // Unchanged power.
      [10, 15, 50, 50],
      [15, 17, 50, 50],
    ].map(([baseKw, upgradeKw, flowKgS, airKw], index) => ({
      id: `R${index}`, baseKw, upgradeKw, flowKgS, airKw, upgraded: index === 3,
    })),
  };
}

// Deliberately enumerate every subset for small rows, independently of the
// planner's ordering, local filtering and search algorithm.
function exhaustiveMaximum(plan) {
  let best = null;
  for (let mask = 0; mask < 2 ** plan.racks.length; mask++) {
    const racks = plan.racks.map((rack, i) => ({ ...rack, upgraded: Boolean(mask & (1 << i)) }));
    const result = evaluateRow({ ...plan, racks });
    if (result.status !== 'pass') continue;
    const count = racks.filter((rack) => rack.upgraded).length;
    if (!best || count > best.count || (count === best.count && result.totalKw < best.totalKw)) {
      best = { count, totalKw: result.totalKw };
    }
  }
  return best;
}

test('best fit matches exhaustive enumeration across mixed loads, reductions and limiting paths', () => {
  const mixed = mixedRow();
  assert.equal(layout(bestFit(mixed)), '10101');
  const cases = [
    mixed,
    { ...mixed, airKw: 82.5 },
    { ...mixed, waterKgS: 86, airKw: 97 },
    { ...mixed, minCapturePct: 42, maxCapturePct: 63, riseK: 3, airKw: 112 },
    { ...mixed, racks: [...mixed.racks].reverse(), waterKgS: 90, airKw: 100 },
    { ...mixed, racks: mixed.racks.slice(3) },
    { ...exampleRow(), racks: exampleRow().racks.slice(0, 6), airKw: 130, waterKgS: 10 },
  ];
  for (const plan of cases) {
    const original = structuredClone(plan);
    const expected = exhaustiveMaximum(plan);
    const best = bestFit(plan);
    assert.deepEqual(plan, original);
    if (!expected) {
      assert.equal(best, null);
      continue;
    }
    assert.equal(evaluateRow(best).status, 'pass');
    assert.equal(selectedCount(best), expected.count);
    assert.equal(evaluateRow(best).totalKw, expected.totalKw);
  }
});

test('cost ranking keeps enough decimal precision to avoid a false tie at the air limit', () => {
  const plan = {
    ...exampleRow(), airKw: 1.0000000000000002, minCapturePct: 0, maxCapturePct: 0,
    racks: [1.99999999999999e-16, 2e-16].map((baseKw, i) => ({
      ...exampleRow().racks[i], baseKw, upgradeKw: 1, upgraded: false,
    })),
  };
  assert.equal(evaluateRow(withCount(plan, 1)).status, 'limit');
  const best = bestFit(plan);
  assert.equal(layout(best), '01');
  assert.equal(evaluateRow(best).status, 'pass');
});

const header = 'rack_id,base_kw,upgrade_kw,water_kg_s,air_kw,upgraded';
const line = 'R_1.0-A,60,90,1.9,24,1';

test('CSV round-trip replaces the schedule while retaining the receiving row assumptions', () => {
  const source = mixedRow();
  const text = exportRackCsv(source);
  assert.equal(text.split('\r\n')[0], header);
  assert.deepEqual(importRackCsv(text, source), source);
  const target = exampleRow();
  assert.deepEqual(importRackCsv(text.replaceAll('\r\n', '\n'), target), { ...target, racks: source.racks });
  const loaded = importRackCsv(`\uFEFF${header}\nR_1.0-A, 6e1, 9E+1, 1.9,24,1\n`, target);
  assert.equal(exportRackCsv(loaded), `${header}\r\n${line}\r\n`);
  assert.deepEqual(target, exampleRow());
});

test('CSV import rejects ambiguous data, duplicate IDs, unsafe cells and oversized input without partial changes', () => {
  const plan = exampleRow();
  const document = `${header}\n${line}`;
  for (const invalid of [
    header, header.replace('base_kw', 'base_w') + '\n' + line,
    document + '\n' + line, document + '\n\n' + line, document + ',extra', document.slice(0, -2),
    document.replace(',24,', ',,'), document.replace(',1.9,', ',-1,'),
    document.replace(',60,', ',NaN,'), document.replace(',90,', ',1e999,'),
    document.replace(',60,', ',1e-999,'), document.replace(',60,', ',0x10,'),
    document.slice(0, -1) + 'true', document.replace('R_1.0-A', '=1+1'),
    header + '\n' + Array.from({ length: 33 }, (_, i) => `R${i},60,90,1.9,24,1`).join('\n'),
  ]) assert.throws(() => importRackCsv(invalid, plan));
  assert.throws(() => importRackCsv(document + ' '.repeat(32_000), plan), /32 KB/);
  assert.throws(() => importRackCsv(document + '\u2009'.repeat(11_000), plan), /32 KB/);
  assert.deepEqual(plan, exampleRow());
  for (const id of ['=1+1', '@sum', '-1', '+1', 'R,2']) {
    assert.throws(() => exportRackCsv({ ...plan, racks: [{ ...plan.racks[0], id }] }), /CSV/);
  }
  assert.throws(() => exportRackCsv({ ...plan, waterKgS: NaN }));
});
