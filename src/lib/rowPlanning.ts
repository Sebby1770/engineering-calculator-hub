import { Decimal } from 'decimal.js';
import { evaluateRow, exampleRow, type RowPlan, type RowRack } from './rowCapacity.ts';

export function selectedCount(plan: RowPlan) {
  return plan.racks.filter((r) => r.upgraded).length;
}

export function rowFromLayout(layout: string | null): RowPlan {
  const plan = exampleRow();
  if (!layout || !/^[01]{8}$/.test(layout)) return plan;
  return { ...plan, racks: plan.racks.map((r, i) => ({ ...r, upgraded: layout[i] === '1' })) };
}

// Keep the user's choices first, then add unselected racks in display order.
export function withCount(plan: RowPlan, count: number): RowPlan {
  const ordered = [...plan.racks.filter((r) => r.upgraded), ...plan.racks.filter((r) => !r.upgraded)];
  const chosen = new Set(ordered.slice(0, Math.max(0, count)));
  return { ...plan, racks: plan.racks.map((r) => ({ ...r, upgraded: chosen.has(r) })) };
}

// There is one shared loop and one air zone. With the same heat split and
// fluid parameters, both demands are nondecreasing functions of total kW.
// Take required and load-reducing upgrades first. The cheapest k remaining
// increments minimise both demands for k, so binary search the passing prefix.
export function bestFit(plan: RowPlan): RowPlan | null {
  const base = evaluateRow(withCount(plan, 0));
  const upgraded = evaluateRow(withCount(plan, plan.racks.length));
  if (base.status === 'invalid' || upgraded.status === 'invalid') return null;
  const Precise = Decimal.clone({ precision: 700 });
  const required = new Set<number>();
  const choices: { index: number; delta: Decimal }[] = [];
  for (const [index, rack] of plan.racks.entries()) {
    const canKeep = base.racks[index].status === 'pass';
    const canChange = upgraded.racks[index].status === 'pass';
    if (!canKeep && !canChange) return null;
    if (!canChange) continue;
    if (!canKeep || rack.upgradeKw <= rack.baseKw) required.add(index);
    else choices.push({ index, delta: new Precise(rack.upgradeKw).minus(rack.baseKw) });
  }
  choices.sort(
    (a, b) =>
      a.delta.cmp(b.delta) ||
      Number(plan.racks[b.index].upgraded) - Number(plan.racks[a.index].upgraded) ||
      a.index - b.index,
  );
  let lo = 0,
    hi = choices.length;
  let best: RowPlan | null = null;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const selected = new Set([...required, ...choices.slice(0, mid).map((c) => c.index)]);
    const candidate = {
      ...plan,
      racks: plan.racks.map((rack, i) => ({ ...rack, upgraded: selected.has(i) })),
    };
    if (evaluateRow(candidate).status === 'pass') {
      best = candidate;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best;
}

const columns = 'rack_id,base_kw,upgrade_kw,water_kg_s,air_kw,upgraded';
const safeId = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$/;

export function exportRackCsv(plan: RowPlan) {
  if (evaluateRow(plan).status === 'invalid') throw new Error('Complete the row before exporting.');
  const rows = plan.racks.map((r) => {
    if (!safeId.test(r.id))
      throw new Error('CSV requires simple rack IDs. Use JSON to preserve these names.');
    return [r.id, r.baseKw, r.upgradeKw, r.flowKgS, r.airKw, Number(r.upgraded)].join(',');
  });
  return [columns, ...rows].join('\r\n') + '\r\n';
}

// Intentionally support a narrow spreadsheet contract. Never infer units or
// silently skip malformed lines. CSV changes the rack schedule, not shared limits.
export function importRackCsv(text: string, plan: RowPlan): RowPlan {
  if (text.length > 32000 || new TextEncoder().encode(text).length > 32000)
    throw new Error('Rack CSV must be at most 32 KB.');
  const [header, ...lines] = text
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split(/\r?\n/);
  if (header !== columns)
    throw new Error('Use the header from Download CSV. Keep the column names and order.');
  if (!lines.length || lines.length > 32) throw new Error('Supply 1 to 32 rack rows.');
  const racks: RowRack[] = lines.map((line, i) => {
    const cells = line.split(',').map((v) => v.trim());
    const [id, ...values] = cells;
    if (cells.length !== 6 || !safeId.test(id) || !/^[01]$/.test(cells[5]))
      throw new Error(`Check CSV line ${i + 2}. Use a simple ID, four numbers and a 0 or 1 upgrade flag.`);
    const [baseKw, upgradeKw, flowKgS, airKw] = values.slice(0, 4).map((v) => {
      if (
        !/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v) ||
        !Number.isFinite(Number(v)) ||
        (Number(v) === 0 && /[1-9]/.test(v.split(/e/i)[0]))
      )
        throw new Error(`Invalid number on CSV line ${i + 2}. Use nonnegative values in the stated units.`);
      return Number(v);
    });
    return { id, baseKw, upgradeKw, flowKgS, airKw, upgraded: cells[5] === '1' };
  });
  const candidate = { ...plan, racks };
  const result = evaluateRow(candidate);
  if (result.status === 'invalid') throw new Error(result.errors[0]);
  return candidate;
}
