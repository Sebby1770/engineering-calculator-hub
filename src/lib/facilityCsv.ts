import { Decimal } from 'decimal.js';
import {
  encodeFacility,
  evaluateFacility,
  MAX_ROWS,
  type FacilityDocument,
  type FacilityPlan,
  type FacilityRow,
} from './facility.ts';
import type { RowRack } from './rowCapacity.ts';

export const INVENTORY_BYTES = 256_000;
const RACK_LIMIT = 32;
const rowFields = [
  'row',
  'water_branch',
  'air_zone',
  'row_water_kg_s',
  'row_air_kw',
  'capture_min_pct',
  'capture_max_pct',
  'cp_kj_kg_k',
  'rise_k',
] as const;
const rackFields = ['rack_id', 'base_kw', 'upgrade_kw', 'water_kg_s', 'air_kw', 'upgraded'] as const;
export const inventoryFields = [...rowFields, ...rackFields] as const;
type Field = (typeof inventoryFields)[number];

// Protect formula-like text, even with whitespace before the operator.
// Double an existing leading apostrophe so the prefix is reversible.
const needsPrefix = /^(?:'|\s*[=+\-@＝＋－＠])/u;
function quote(value: string) {
  return '"' + (needsPrefix.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"';
}
function rowValues(row: FacilityRow) {
  const p = row.plan;
  return [
    p.name,
    row.waterId,
    row.airId,
    p.waterKgS,
    p.airKw,
    p.minCapturePct,
    p.maxCapturePct,
    p.cpKjKgK,
    p.riseK,
  ];
}
function rackValues(r: RowRack) {
  return [r.id, r.baseKw, r.upgradeKw, r.flowKgS, r.airKw, Number(r.upgraded)];
}
function checkBytes(text: string) {
  if (text.length > INVENTORY_BYTES || new TextEncoder().encode(text).length > INVENTORY_BYTES)
    throw new Error('Use a UTF-8 inventory up to 256 KB.');
}
export function inventoryCsv(plan: FacilityPlan) {
  const result = evaluateFacility(plan);
  if (result.status === 'invalid') throw new Error(result.errors.join(' '));
  const lines = plan.rows.flatMap((row) =>
    row.plan.racks.map((rack) =>
      [...rowValues(row), ...rackValues(rack)]
        .map((value) => (typeof value === 'string' ? quote(value) : value))
        .join(','),
    ),
  );
  const text = [inventoryFields.join(','), ...lines].join('\r\n') + '\r\n';
  checkBytes(text);
  return text;
}

// Row names and IDs cannot contain control characters, including line breaks.
// Parse each physical line separately so error line numbers match the sheet.
function split(line: string, separator: string) {
  const cells: string[] = [];
  let i = 0;
  while (i <= line.length) {
    if (cells.length === inventoryFields.length)
      throw new Error('Too many cells. Check delimiters and quotes.');
    let cell = '';
    if (line[i] === '"') {
      i++;
      while (true) {
        if (i === line.length) throw new Error('Unclosed quote. Keep each rack on a single line.');
        const ch = line[i++];
        if (ch !== '"') cell += ch;
        else if (line[i] === '"') {
          cell += '"';
          i++;
        } else break;
      }
      if (i < line.length && line[i] !== separator) throw new Error('Unexpected text after a closing quote.');
    } else {
      const start = i;
      while (i < line.length && line[i] !== separator) {
        if (line[i] === '"') throw new Error('Quote the entire cell and double any embedded quotes.');
        i++;
      }
      cell = line.slice(start, i);
    }
    cells.push(cell);
    i++;
  }
  return cells;
}

function label(raw: string, field: 'row' | 'rack_id', limit: number) {
  const value = raw.startsWith("'") && needsPrefix.test(raw.slice(1)) ? raw.slice(1) : raw;
  if (!value.trim() || value.length > limit || /[\p{Cc}\p{Bidi_Control}]/u.test(value))
    throw new Error(`${field} must have 1–${limit} characters without control marks.`);
  return value;
}

function number(raw: string, field: Field) {
  const value = raw.trim();
  const parsed = Number(value);
  if (!/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(parsed))
    throw new Error(`${field} needs a nonnegative decimal in the header units. Use a point for decimals.`);
  if ((parsed === 0 && /[1-9]/.test(value.split(/e/i)[0])) || !new Decimal(value).eq(parsed))
    throw new Error(`${field} exceeds the supported range or precision. Round explicitly before importing.`);
  if ((field === 'cp_kj_kg_k' || field === 'rise_k') && parsed <= 0)
    throw new Error(`${field} must be positive.`);
  if ((field === 'capture_min_pct' || field === 'capture_max_pct') && parsed > 100)
    throw new Error(`${field} must be from 0 to 100.`);
  return parsed;
}

function readRecord(get: (field: Field) => string, plan: FacilityPlan) {
  const waterId = get('water_branch').trim();
  const airId = get('air_zone').trim();
  if (!plan.water.some((g) => g.id === waterId))
    throw new Error(
      'water_branch must match an existing branch (' + plan.water.map((g) => g.id).join(', ') + ').',
    );
  if (!plan.air.some((g) => g.id === airId))
    throw new Error('air_zone must match an existing zone (' + plan.air.map((g) => g.id).join(', ') + ').');
  const n = (field: Field) => number(get(field), field);
  const row: FacilityRow = {
    waterId,
    airId,
    plan: {
      name: label(get('row'), 'row', 80),
      waterKgS: n('row_water_kg_s'),
      airKw: n('row_air_kw'),
      minCapturePct: n('capture_min_pct'),
      maxCapturePct: n('capture_max_pct'),
      cpKjKgK: n('cp_kj_kg_k'),
      riseK: n('rise_k'),
      racks: [],
    },
  };
  if (row.plan.minCapturePct > row.plan.maxCapturePct)
    throw new Error('capture_min_pct exceeds capture_max_pct.');
  const flag = get('upgraded').trim();
  if (flag !== '0' && flag !== '1') throw new Error('upgraded must be 0 for base or 1 for upgrade.');
  const rack: RowRack = {
    id: label(get('rack_id'), 'rack_id', 32),
    baseKw: n('base_kw'),
    upgradeKw: n('upgrade_kw'),
    flowKgS: n('water_kg_s'),
    airKw: n('air_kw'),
    upgraded: flag === '1',
  };
  return { row, rack };
}

function fieldOrder(names: string[]) {
  const unknown = names.filter((name) => !inventoryFields.some((f) => f === name));
  const missing = inventoryFields.filter((name) => !names.includes(name));
  const duplicate = names.filter((name, i) => names.indexOf(name) !== i);
  const issues = [
    unknown.length && 'Unknown column(s) ' + unknown.map((v) => v.slice(0, 40) || '(blank)').join(', '),
    missing.length && 'Missing ' + missing.join(', '),
    duplicate.length && 'Duplicate column(s) ' + duplicate.map((v) => v.slice(0, 40)).join(', '),
  ].filter(Boolean);
  if (issues.length) throw new Error('Line 1. ' + issues.join('. ') + '. Use the headers in the template.');
  return new Map(inventoryFields.map((key) => [key, names.indexOf(key)]));
}

function changes(before: FacilityPlan, after: FacilityPlan) {
  const previous = new Map(before.rows.map((row) => [row.plan.name, row]));
  const removed = before.rows.filter(
    (row) => !after.rows.some((candidate) => candidate.plan.name === row.plan.name),
  );
  const rows = after.rows.map((row) => {
    const old = previous.get(row.plan.name);
    const existing = new Map(old?.plan.racks.map((r) => [r.id, r]));
    const missing = new Set(existing.keys());
    const added: string[] = [];
    const edited: string[] = [];
    for (const rack of row.plan.racks) {
      const original = existing.get(rack.id);
      missing.delete(rack.id);
      if (!original) added.push(rack.id);
      else if (rackValues(original).some((v, i) => v !== rackValues(rack)[i])) edited.push(rack.id);
    }
    const settings = old ? rowFields.filter((_, i) => rowValues(row)[i] !== rowValues(old)[i]) : [];
    return { old, added, edited, missing: [...missing], settings };
  });
  const lost =
    removed.reduce((sum, r) => sum + r.plan.racks.length, 0) +
    rows.reduce((sum, r) => sum + r.missing.length, 0);
  return { rows, removed, lost };
}

export function previewInventory(text: string, doc: FacilityDocument) {
  checkBytes(text);
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
  if (lines.at(-1) === '') lines.pop();
  if (lines.length < 2 || lines.length > 1 + RACK_LIMIT * MAX_ROWS)
    throw new Error('Include a header and 1 to 256 rack lines.');
  const separator = lines[0].includes('\t') ? '\t' : ',';
  const order = fieldOrder(split(lines[0], separator).map((v) => v.trim()));
  const records = new Map<string, { row: FacilityRow; first: number }>();
  const issues: string[] = [];
  for (let i = 1; i < lines.length; i++) {
    try {
      const cells = split(lines[i], separator);
      if (cells.length !== inventoryFields.length)
        throw new Error(`Expected ${inventoryFields.length} cells, found ${cells.length}.`);
      const { row, rack } = readRecord((field) => cells[order.get(field)!], doc.plan);
      const name = row.plan.name.trim();
      const original = records.get(name);
      if (original) {
        const different = rowFields.find(
          (_, index) => rowValues(original.row)[index] !== rowValues(row)[index],
        );
        if (different)
          throw new Error(
            `${different} differs from line ${original.first}. Repeat the same settings for each rack in this row.`,
          );
      } else {
        if (records.size === MAX_ROWS) throw new Error('Include at most eight different rows.');
        records.set(name, { row, first: i + 1 });
      }
      const racks = (original?.row ?? row).plan.racks;
      if (racks.length === RACK_LIMIT) throw new Error('A row can contain at most 32 racks.');
      if (racks.some((r) => r.id.trim() === rack.id.trim()))
        throw new Error('Duplicate rack_id in this row.');
      racks.push(rack);
    } catch (error) {
      issues.push(`Line ${i + 1}. ${error instanceof Error ? error.message : 'Check this record.'}`);
    }
  }
  if (issues.length)
    throw new Error(
      [
        ...issues.slice(0, 12),
        ...(issues.length > 12 ? [`Plus ${issues.length - 12} more lines to check.`] : []),
      ].join('\n'),
    );
  const plan = { ...doc.plan, rows: [...records.values()].map((item) => item.row) };
  // Validate the new plan against all existing model, version and save limits,
  // including the baseline. Do not trust spreadsheet status or derived values.
  encodeFacility(plan, doc.comparisons);
  const result = evaluateFacility(plan);
  return { plan, result, ...changes(doc.plan, plan), separator };
}
export type InventoryPreview = ReturnType<typeof previewInventory>;
