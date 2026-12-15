import { Decimal } from 'decimal.js';
import {
  createDesignEvaluator, DESIGN_ENGINE_VERSION,
  type DesignCheck, type DesignResult, type DesignStatus,
} from './designEngine.ts';

export const ROW_MODEL_VERSION = '1.0.0';
export const ROW_FILE_MAX_BYTES = 128_000;
export type CapacityStatus = DesignStatus;
export type RowRack = {
  id: string;
  baseKw: number;
  upgradeKw: number;
  flowKgS: number;
  airKw: number;
  upgraded: boolean;
};

export type RowPlan = {
  name: string;
  waterKgS: number;
  airKw: number;
  minCapturePct: number;
  maxCapturePct: number;
  cpKjKgK: number;
  riseK: number;
  racks: RowRack[];
};

export type CapacityCheck = Pick<DesignCheck, 'capacity' | 'demand' | 'margin' | 'status'>;
export type RackCapacity = {
  id: string;
  powerKw: number;
  water: CapacityCheck;
  air: CapacityCheck;
  status: CapacityStatus;
};

export type RowCapacity = {
  status: CapacityStatus;
  errors: string[];
  totalKw: number;
  water: CapacityCheck;
  air: CapacityCheck;
  racks: RackCapacity[];
};

export function exampleRow(): RowPlan {
  return {
    name: 'Row A', waterKgS: 12.5, airKw: 150, minCapturePct: 75, maxCapturePct: 85,
    cpKjKgK: 4.18, riseK: 10,
    racks: Array.from({ length: 8 }, (_, index) => ({
      id: `R${String(index + 1).padStart(2, '0')}`,
      baseKw: 60, upgradeKw: 90, flowKgS: 1.9, airKw: 24, upgraded: index < 3,
    })),
  };
}

function fields(value: unknown, keys: string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function label(value: unknown, max: number) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max
    && !/[\p{Cc}\p{Bidi_Control}]/u.test(value);
}

function nonnegative(value: number, name: string) {
  if (!Number.isFinite(value) || value < 0) throw new Error(`Enter a nonnegative number for ${name}.`);
}

function validatePlan(plan: RowPlan) {
  if (!fields(plan, ['name', 'waterKgS', 'airKw', 'minCapturePct', 'maxCapturePct', 'cpKjKgK', 'riseK', 'racks'])) {
    throw new Error('Check the row plan for missing or unexpected fields.');
  }
  if (!label(plan.name, 80)) throw new Error('Give the plan a name of 1 to 80 characters.');
  if (!Array.isArray(plan.racks) || plan.racks.length < 1 || plan.racks.length > 32) {
    throw new Error('Include 1 to 32 racks in the row.');
  }
  nonnegative(plan.waterKgS, 'shared water flow');
  nonnegative(plan.airKw, 'shared air capacity');
  const ids = new Set<string>();
  for (const [index, rack] of plan.racks.entries()) {
    if (!fields(rack, ['id', 'baseKw', 'upgradeKw', 'flowKgS', 'airKw', 'upgraded'])
      || typeof rack.upgraded !== 'boolean') {
      throw new Error(`Check the load selection and fields for rack ${index + 1}.`);
    }
    if (!label(rack.id, 32) || ids.has(rack.id.trim())) {
      throw new Error('Give each rack a unique ID of 1 to 32 characters.');
    }
    ids.add(rack.id.trim());
    nonnegative(rack.baseKw, `${rack.id} base load`);
    nonnegative(rack.upgradeKw, `${rack.id} upgraded load`);
    nonnegative(rack.flowKgS, `${rack.id} water allocation`);
    nonnegative(rack.airKw, `${rack.id} air capacity`);
  }
}

// Keep the sum independent of rack order across the full exponent span of
// finite input numbers. Only the two shared checks need an aggregate division.
const Precise = Decimal.clone({ precision: 700 });

function numeric(value: Decimal) {
  const result = value.toNumber();
  if (!Number.isFinite(result) || (result === 0 && !value.isZero())) {
    throw new Error('The row result is outside the supported numerical range.');
  }
  return result;
}

function sharedCheck(capacity: number, duty: Decimal, perUnit: Decimal): CapacityCheck {
  // Subtract in kW before dividing, so recurring flow values cannot turn a
  // row exactly at capacity into a pass or fail.
  const balance = new Precise(capacity).mul(perUnit).minus(duty);
  return {
    demand: numeric(duty.div(perUnit)), capacity, margin: numeric(balance.div(perUnit)),
    status: balance.isZero() ? 'limit' : balance.isNegative() ? 'fail' : 'pass',
  };
}

function localCheck(run: DesignResult, id: string): CapacityCheck {
  const check = run.checks.find((check) => check.id === id);
  if (!check) throw new Error('Missing rack limit check.');
  const { capacity, demand, margin, status } = check;
  return { capacity, demand, margin, status };
}

function peakHeat(run: DesignResult, id: string) {
  const metric = run.metrics.find((metric) => metric.id === id);
  if (!metric || metric.unit !== 'kW') throw new Error('Missing peak heat value in kW.');
  return metric.decimalValue ?? metric.value;
}

export function evaluateRow(plan: RowPlan): RowCapacity {
  try {
    validatePlan(plan);
    const { cpKjKgK, riseK, minCapturePct, maxCapturePct } = plan;
    const evaluate = createDesignEvaluator();
    let total = new Precise(0);
    let waterHeat = new Precise(0);
    let airHeat = new Precise(0);
    const racks = plan.racks.map(({ id, baseKw, upgradeKw, upgraded, flowKgS, airKw }) => {
      const powerKw = upgraded ? upgradeKw : baseKw;
      const run = evaluate('rack', {
        powerKw, flowKgS, airKw, cpKjKgK, riseK,
        capturePct: minCapturePct, minCapturePct, maxCapturePct,
      });
      if (run.status === 'invalid') throw new Error(`${id} — ${run.reasons.join(' ')}`);
      total = total.plus(powerKw);
      // Water and air peak at opposite capture endpoints. Sum each peak
      // separately and convert the total water duty to mass flow just once.
      waterHeat = waterHeat.plus(peakHeat(run, 'peakWaterHeat'));
      airHeat = airHeat.plus(peakHeat(run, 'peakAirHeat'));
      return {
        id, powerKw, status: run.rangeStatus,
        water: localCheck(run, 'rangeWater'), air: localCheck(run, 'rangeAir'),
      };
    });
    const water = sharedCheck(plan.waterKgS, waterHeat, new Precise(cpKjKgK).mul(riseK));
    const air = sharedCheck(plan.airKw, airHeat, new Precise(1));
    const statuses = [water.status, air.status, ...racks.map((rack) => rack.status)];
    const status = statuses.includes('fail') ? 'fail' : statuses.includes('limit') ? 'limit' : 'pass';
    return { status, errors: [], totalKw: numeric(total), water, air, racks };
  } catch (error) {
    const invalid: CapacityCheck = { status: 'invalid', demand: 0, capacity: 0, margin: 0 };
    return {
      status: 'invalid', errors: [error instanceof Error ? error.message : 'Check the row inputs.'],
      totalKw: 0, water: { ...invalid }, air: { ...invalid }, racks: [],
    };
  }
}

type RowBundle = { plan: RowPlan; comparisons: RowPlan[] };

function validateBundle({ plan, comparisons }: RowBundle) {
  if (!Array.isArray(comparisons) || comparisons.length > 3) {
    throw new Error('Include up to three saved comparisons.');
  }
  for (const [index, scenario] of [plan, ...comparisons].entries()) {
    const result = evaluateRow(scenario);
    if (result.status === 'invalid') {
      const name = index === 0 ? 'Plan' : `Comparison ${index}`;
      throw new Error(`${name} — ${result.errors.join(' ')}`);
    }
  }
}

function checkSize(text: string) {
  if (typeof text !== 'string' || text.length > ROW_FILE_MAX_BYTES
    || new TextEncoder().encode(text).length > ROW_FILE_MAX_BYTES) {
    throw new Error('Use a row plan file up to 128 KB.');
  }
}

// Only input data crosses the file boundary. Neither a saved verdict nor a
// calculated margin can override the current evaluation.
export function encodeRow(plan: RowPlan, comparisons: RowPlan[]): string {
  validateBundle({ plan, comparisons });
  const text = JSON.stringify({
    schema: 1, model: ROW_MODEL_VERSION, engine: DESIGN_ENGINE_VERSION, plan, comparisons,
  }, null, 2);
  checkSize(text);
  return text;
}

export function decodeRow(text: string): RowBundle {
  checkSize(text);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Choose a valid row plan JSON file.');
  }
  if (!fields(data, ['schema', 'model', 'engine', 'plan', 'comparisons']) || data.schema !== 1
    || data.model !== ROW_MODEL_VERSION || data.engine !== DESIGN_ENGINE_VERSION) {
    throw new Error('Unsupported row plan format or model version. Keep the original file.');
  }
  const bundle = { plan: data.plan as RowPlan, comparisons: data.comparisons as RowPlan[] };
  validateBundle(bundle);
  return bundle;
}
