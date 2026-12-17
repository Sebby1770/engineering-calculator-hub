import { Decimal } from 'decimal.js';

export type LoadStage = { name: string; minutes: number; loadW: number };
export type BatteryMission = {
  name: string;
  voltageV: number;
  capacityAh: number;
  usablePct: number;
  efficiencyPct: number;
  currentLimitA: number;
  cycles: number;
  stages: LoadStage[];
};
export type MissionDocument = { plan: BatteryMission; comparison: BatteryMission | null };
export const MISSION_FILE_MAX_BYTES = 64_000;
export const MAX_STAGES = 12;
export const MAX_CYCLES = 1_000_000;
export const MISSION_MODEL_VERSION = '1.0.0';

export const missions: BatteryMission[] = [
  {
    name: 'Survey rover',
    voltageV: 24,
    capacityAh: 20,
    usablePct: 85,
    efficiencyPct: 92,
    currentLimitA: 18,
    cycles: 4,
    stages: [
      { name: 'Transit', minutes: 12, loadW: 180 },
      { name: 'Scan', minutes: 10, loadW: 84 },
      { name: 'Climb', minutes: 5, loadW: 320 },
      { name: 'Relay', minutes: 3, loadW: 40 },
    ],
  },
  {
    name: 'Field station',
    voltageV: 12,
    capacityAh: 7,
    usablePct: 80,
    efficiencyPct: 90,
    currentLimitA: 2,
    cycles: 24,
    stages: [
      { name: 'Monitor', minutes: 50, loadW: 1.2 },
      { name: 'Sample', minutes: 8, loadW: 6 },
      { name: 'Transmit', minutes: 2, loadW: 18 },
    ],
  },
  {
    name: 'Mobile studio',
    voltageV: 48,
    capacityAh: 40,
    usablePct: 90,
    efficiencyPct: 88,
    currentLimitA: 20,
    cycles: 1,
    stages: [
      { name: 'Setup', minutes: 20, loadW: 115 },
      { name: 'Record', minutes: 60, loadW: 620 },
      { name: 'Render', minutes: 25, loadW: 900 },
      { name: 'Backup', minutes: 30, loadW: 160 },
    ],
  },
];

function exactFields(value: unknown, keys: string[]) {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}

function checkLabel(value: string, title: string, max: number) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > max ||
    /[\p{Cc}\p{Bidi_Control}]/u.test(value)
  )
    throw new Error(`Enter a ${title} of 1 to ${max} characters.`);
}

function checkNumber(value: number, title: string, min = 0.000001, max = 1_000_000) {
  if (!Number.isFinite(value) || value < min || value > max)
    throw new Error(`Enter ${title} between ${min} and ${max}.`);
}

function validate(plan: BatteryMission) {
  if (
    !exactFields(plan, [
      'name',
      'voltageV',
      'capacityAh',
      'usablePct',
      'efficiencyPct',
      'currentLimitA',
      'cycles',
      'stages',
    ])
  )
    throw new Error('Check the mission for missing or unexpected fields.');
  checkLabel(plan.name, 'mission name', 64);
  checkNumber(plan.voltageV, 'nominal voltage in V');
  checkNumber(plan.capacityAh, 'capacity in Ah');
  checkNumber(plan.usablePct, 'usable capacity in %', 0.000001, 100);
  checkNumber(plan.efficiencyPct, 'converter efficiency in %', 0.000001, 100);
  checkNumber(plan.currentLimitA, 'current limit in A');
  checkNumber(plan.cycles, 'the cycle count', 1, MAX_CYCLES);
  if (!Number.isInteger(plan.cycles)) throw new Error('Use a whole number of cycles.');
  if (!Array.isArray(plan.stages) || plan.stages.length < 1 || plan.stages.length > MAX_STAGES)
    throw new Error(`Include 1 to ${MAX_STAGES} stages.`);
  for (const [i, stage] of plan.stages.entries()) {
    if (!exactFields(stage, ['name', 'minutes', 'loadW']))
      throw new Error(`Check the fields for stage ${i + 1}.`);
    checkLabel(stage.name, `stage ${i + 1} name`, 32);
    checkNumber(stage.minutes, `stage ${i + 1} duration in minutes`);
    checkNumber(stage.loadW, `stage ${i + 1} load in W`, stage.loadW === 0 ? 0 : 0.000001);
  }
  if (plan.stages.every((s) => s.loadW === 0)) throw new Error('Give at least one stage a positive load.');
}

export function encodeMission(plan: BatteryMission, comparison: BatteryMission | null = null): string {
  validate(plan);
  if (comparison !== null) validate(comparison);
  return JSON.stringify(
    { schema: 'battery-mission', version: MISSION_MODEL_VERSION, plan, comparison },
    null,
    2,
  );
}

export function decodeMission(text: string): MissionDocument {
  if (new TextEncoder().encode(text).byteLength > MISSION_FILE_MAX_BYTES)
    throw new Error('Choose a mission file smaller than 64 kB.');
  let doc;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new Error('Choose a valid battery mission JSON file.');
  }
  if (
    !exactFields(doc, ['schema', 'version', 'plan', 'comparison']) ||
    doc.schema !== 'battery-mission' ||
    doc.version !== MISSION_MODEL_VERSION
  )
    throw new Error('Unsupported battery mission file or model version.');
  validate(doc.plan);
  if (doc.comparison !== null) validate(doc.comparison);
  return { plan: doc.plan, comparison: doc.comparison };
}

// Compare in delivered watt-minutes and watts before any division by 60 or efficiency.
// 128 digits cover products and sums across all supported input ranges.
const D = Decimal.clone({ precision: 128 });
function calculate(plan: BatteryMission) {
  const { voltageV, capacityAh, currentLimitA, cycles, stages } = plan;
  const efficiency = new D(plan.efficiencyPct).div(100);
  const nominal = new D(voltageV).times(capacityAh);
  const usable = nominal.times(plan.usablePct).div(100);
  const wattMinutes = stages.map((s) => new D(s.minutes).times(s.loadW));
  const cycleDemand = D.sum(...wattMinutes);
  const duration = D.sum(...stages.map((s) => s.minutes));
  const available = usable.times(60).times(efficiency);
  const requested = cycleDemand.times(cycles);
  const balance = available.minus(requested);
  const toPackWh = (value: Decimal) => value.div(efficiency).div(60).toNumber();
  const peakW = Math.max(...stages.map((s) => s.loadW));
  const wattsPerAmp = new D(voltageV).times(efficiency);
  const powerBalance = wattsPerAmp.times(currentLimitA).minus(peakW);
  const status =
    balance.lt(0) || powerBalance.lt(0) ? 'fail' : balance.eq(0) || powerBalance.eq(0) ? 'limit' : 'pass';

  // The last powered stage may end exactly at depletion before a zero-load tail.
  // Skip only cycles where energy remains, then trace the next cycle once.
  const preceding = available.div(cycleDemand).ceil().minus(1);
  const maxCycles = powerBalance.gt(0) ? D.min(preceding, MAX_CYCLES).toNumber() : 0;
  let remaining = available.minus(preceding.times(cycleDemand));
  let elapsed = preceding.times(duration);
  let depletedAt = 0;
  for (const [i, demand] of wattMinutes.entries()) {
    if (remaining.lte(demand)) {
      elapsed = elapsed.plus(remaining.div(stages[i].loadW));
      depletedAt = i;
      break;
    }
    remaining = remaining.minus(demand);
    elapsed = elapsed.plus(stages[i].minutes);
  }

  return {
    status,
    maxCycles,
    marginAtMaxWh: toPackWh(available.minus(cycleDemand.times(maxCycles))),
    nominalWh: nominal.toNumber(),
    usableWh: usable.toNumber(),
    loadWh: requested.div(60).toNumber(),
    lossWh: toPackWh(requested.times(new D(1).minus(efficiency))),
    packWh: toPackWh(requested),
    marginWh: toPackWh(balance),
    minimumAh: requested.times(100).div(60).div(wattsPerAmp).div(plan.usablePct).toNumber(),
    cycleMinutes: duration.toNumber(),
    totalMinutes: duration.times(cycles).toNumber(),
    enduranceMinutes: elapsed.toNumber(),
    depletedAt,
    peakAt: stages.findIndex((s) => s.loadW === peakW),
    peakA: new D(peakW).div(wattsPerAmp).toNumber(),
    marginA: powerBalance.div(wattsPerAmp).toNumber(),
    stages: stages.map((s, i) => ({
      packWh: toPackWh(wattMinutes[i]),
      amps: new D(s.loadW).div(wattsPerAmp).toNumber(),
      exceedsLimit: wattsPerAmp.times(currentLimitA).lt(s.loadW),
    })),
  } as const;
}

export type MissionResult = ReturnType<typeof calculate>;
export function evaluateMission(plan: BatteryMission): MissionResult | { status: 'invalid'; error: string } {
  try {
    validate(plan);
    return calculate(plan);
  } catch (error) {
    return { status: 'invalid', error: error instanceof Error ? error.message : 'Check the mission inputs.' };
  }
}
