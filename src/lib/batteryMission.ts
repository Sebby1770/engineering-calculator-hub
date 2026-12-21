import { Decimal } from 'decimal.js';

export type LoadStage = { name: string; minutes: number; loadW: number };
// Total series resistance of each segment, including its return path.
export type SupplyPath = {
  wireMohm: number;
  contactMohm: number;
  boardMohm: number;
  minInputV: number;
};
export type BatteryMission = {
  supply?: SupplyPath;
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
export const MISSION_MODEL_VERSION = '1.1.0';
const LEGACY_VERSION = '1.0.0';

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

// The same load and pack as Survey rover, with a restrictive converter input.
missions.push({
  ...missions[0],
  name: 'Long cable',
  stages: missions[0].stages.map((stage) => ({ ...stage })),
  supply: { wireMohm: 120, contactMohm: 15, boardMohm: 5, minInputV: 22 },
});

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

function validate(plan: BatteryMission, allowSupply = true) {
  const hasSupply = allowSupply && !!plan && Object.hasOwn(plan, 'supply');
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
      ...(hasSupply ? ['supply'] : []),
    ])
  )
    throw new Error('Check the mission for missing or unexpected fields.');
  if (hasSupply) {
    const path = plan.supply;
    if (!path || !exactFields(path, ['wireMohm', 'contactMohm', 'boardMohm', 'minInputV']))
      throw new Error('Check the supply path for missing or unexpected fields.');
    for (const [key, title] of [
      ['wireMohm', 'wire'],
      ['contactMohm', 'contact'],
      ['boardMohm', 'board'],
    ] as const) {
      checkNumber(path[key], title + ' resistance in mΩ', path[key] === 0 ? 0 : 0.000001);
    }
    checkNumber(path.minInputV, 'minimum converter input in V', path.minInputV === 0 ? 0 : 0.000001);
  }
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
    {
      schema: 'battery-mission',
      version: plan.supply || comparison?.supply ? MISSION_MODEL_VERSION : LEGACY_VERSION,
      plan,
      comparison,
    },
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
    (doc.version !== MISSION_MODEL_VERSION && doc.version !== LEGACY_VERSION)
  )
    throw new Error('Unsupported battery mission file or model version.');
  validate(doc.plan, doc.version !== LEGACY_VERSION);
  if (doc.comparison !== null) validate(doc.comparison, doc.version !== LEGACY_VERSION);
  return { plan: doc.plan, comparison: doc.comparison };
}

// Use a common scale for energy, peak current and voltage thresholds. For
// positive series resistance R, the low-current solution of P = η I (V − IR)
// has 2ηR I = ηV − √((ηV)² − 4ηRP). Keeping the numerator through the
// comparisons avoids a recurring current at an exact limit. Inputs are
// bounded above and below, leaving ample guard digits for the subtraction.
const D = Decimal.clone({ precision: 128 });

class NoOperatingPoint extends Error {
  readonly stage: number;
  readonly ceilingW: number;
  constructor(stage: number, name: string, ceilingW: number) {
    super(`Stage ${stage + 1} (${name}) requires more power than the supply path can deliver.`);
    this.stage = stage;
    this.ceilingW = ceilingW;
  }
}

function calculate(plan: BatteryMission) {
  const { voltageV, capacityAh, currentLimitA, cycles, stages, supply } = plan;
  const efficiency = new D(plan.efficiencyPct).div(100);
  const voltage = new D(voltageV);
  const nominal = voltage.times(capacityAh);
  const usable = nominal.times(plan.usablePct).div(100);
  const resistanceMohm = supply ? D.sum(supply.wireMohm, supply.contactMohm, supply.boardMohm) : new D(0);
  const resistance = resistanceMohm.div(1000);
  const wattsPerAmp = voltage.mul(efficiency);
  const factor = resistance.isZero() ? new D(1) : resistance.mul(2);
  const scale = efficiency.mul(factor);
  const currentScale = scale.mul(voltage);
  const voltageScale = voltage.mul(currentScale);
  const currentCeiling = currentScale.mul(currentLimitA);
  const points = stages.map((stage, i) => {
    const { loadW, minutes } = stage;
    const discriminant = wattsPerAmp.pow(2).minus(efficiency.times(4).times(resistance).times(loadW));
    if (discriminant.lt(0)) {
      throw new NoOperatingPoint(
        i,
        stage.name,
        voltage.pow(2).mul(efficiency).div(4).div(resistance).toNumber(),
      );
    }
    const watts = resistance.isZero() ? new D(loadW) : voltage.times(wattsPerAmp.minus(discriminant.sqrt()));
    const drop = watts.times(resistance);
    const input = voltageScale.minus(drop);
    return {
      watts,
      wattMinutes: watts.times(minutes),
      amps: watts.div(currentScale),
      currentMargin: currentCeiling.minus(watts),
      input,
      drop,
      voltageMargin: input.minus(currentScale.times(supply?.minInputV ?? 0)),
      atTransferLimit: discriminant.eq(0),
    };
  });
  const peakW = Math.max(...stages.map((stage) => stage.loadW));
  const peakAt = stages.findIndex((s) => s.loadW === peakW);
  const peak = points[peakAt];
  const cycleDemand = D.sum(...points.map((p) => p.wattMinutes));
  const duration = D.sum(...stages.map((s) => s.minutes));
  const available = usable.mul(60).mul(scale);
  const requested = cycleDemand.mul(cycles);
  const balance = available.minus(requested);
  const toPackWh = (value: Decimal) => value.div(scale).div(60).toNumber();
  const delivered = D.sum(...stages.map((s) => new D(s.minutes).mul(s.loadW))).mul(cycles);
  const converterInput = delivered.mul(factor);
  const pathLoss = requested.minus(converterInput);
  const limits = [peak.currentMargin, peak.voltageMargin];
  const pathHasMargin = !peak.atTransferLimit && limits.every((n) => n.gt(0));
  const status =
    balance.lt(0) || limits.some((n) => n.lt(0))
      ? 'fail'
      : balance.isZero() || !pathHasMargin
        ? 'limit'
        : 'pass';

  // Skip complete cycles that leave energy, then walk the final cycle.
  // Ending on a powered stage before an idle tail is meaningful.
  const preceding = available.div(cycleDemand).ceil().minus(1);
  const maxCycles = pathHasMargin ? D.min(preceding, MAX_CYCLES).toNumber() : 0;
  let remaining = available.minus(preceding.mul(cycleDemand));
  let elapsed = preceding.times(duration);
  let depletedAt = 0;
  for (const [i, { watts, wattMinutes }] of points.entries()) {
    if (remaining.lte(wattMinutes)) {
      elapsed = elapsed.plus(remaining.div(watts));
      depletedAt = i;
      break;
    }
    remaining = remaining.minus(wattMinutes);
    elapsed = elapsed.plus(stages[i].minutes);
  }

  const segmentWh = (milliohms: number) =>
    resistance.isZero() ? 0 : toPackWh(pathLoss.times(milliohms).div(resistanceMohm));
  return {
    status,
    maxCycles,
    marginAtMaxWh: toPackWh(available.minus(cycleDemand.times(maxCycles))),
    nominalWh: nominal.toNumber(),
    usableWh: usable.toNumber(),
    loadWh: delivered.div(60).toNumber(),
    lossWh: toPackWh(converterInput.times(new D(1).minus(efficiency))),
    packWh: toPackWh(requested),
    marginWh: toPackWh(balance),
    minimumAh: requested.mul(100).div(60).div(currentScale).div(plan.usablePct).toNumber(),
    cycleMinutes: duration.toNumber(),
    totalMinutes: duration.times(cycles).toNumber(),
    enduranceMinutes: elapsed.toNumber(),
    depletedAt,
    peakAt,
    peakA: peak.amps.toNumber(),
    marginA: peak.currentMargin.div(currentScale).toNumber(),
    stages: points.map((p) => ({
      packWh: toPackWh(p.wattMinutes),
      amps: p.amps.toNumber(),
      exceedsLimit: p.currentMargin.lt(0),
    })),
    supply: supply
      ? {
          resistanceMohm: resistanceMohm.toNumber(),
          minInputV: peak.input.div(currentScale).toNumber(),
          marginV: peak.voltageMargin.div(currentScale).toNumber(),
          atTransferLimit: peak.atTransferLimit,
          lossWh: toPackWh(pathLoss),
          wireWh: segmentWh(supply.wireMohm),
          contactWh: segmentWh(supply.contactMohm),
          boardWh: segmentWh(supply.boardMohm),
          stages: points.map((p, i) => ({
            packW: p.watts.div(scale).toNumber(),
            lossW: p.watts.minus(factor.mul(stages[i].loadW)).div(scale).toNumber(),
            conversionLossW: new D(stages[i].loadW)
              .mul(new D(1).minus(efficiency))
              .div(efficiency)
              .toNumber(),
            dropV: p.drop.div(currentScale).toNumber(),
            inputV: p.input.div(currentScale).toNumber(),
            marginV: p.voltageMargin.div(currentScale).toNumber(),
            atTransferLimit: p.atTransferLimit,
          })),
        }
      : null,
  } as const;
}

export type MissionResult = ReturnType<typeof calculate>;
type Invalid = { status: 'invalid'; error: string; unreachable?: { stage: number; ceilingW: number } };
export function evaluateMission(plan: BatteryMission): MissionResult | Invalid {
  try {
    validate(plan);
    return calculate(plan);
  } catch (error) {
    if (error instanceof NoOperatingPoint)
      return {
        status: 'invalid',
        error: error.message,
        unreachable: { stage: error.stage, ceilingW: error.ceilingW },
      };
    return { status: 'invalid', error: error instanceof Error ? error.message : 'Check the mission inputs.' };
  }
}

// On the high-voltage branch, increasing series resistance increases source
// current, drop and required pack energy. A binary search finds the last
// whole milliohm with strictly positive margins across the complete mission.
export function wireBudget(plan: BatteryMission) {
  const supply = plan.supply;
  if (!supply) return null;
  const at = (wireMohm: number) => evaluateMission({ ...plan, supply: { ...supply, wireMohm } });
  let low = 0;
  let high = 1_000_000;
  const ideal = at(0);
  if (ideal.status !== 'pass') return null;
  while (low < high) {
    const value = Math.ceil((low + high) / 2);
    if (at(value).status === 'pass') low = value;
    else high = value - 1;
  }
  return low;
}
