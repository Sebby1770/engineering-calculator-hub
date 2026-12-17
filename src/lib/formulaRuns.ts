import { activeFormulaFields } from './formulaInputs.ts';
import type { EngineeringToolDefinition } from '../data/professionalCalculators.ts';
import { createId, type CalculatorCapture, type FormulaRun, type WorkspaceEntry } from './workspace.ts';

export function calculateFormulaRun(definition: EngineeringToolDefinition, values: Record<string, string>): FormulaRun {
  const inputs = activeFormulaFields(definition.fields, values).map((field) => {
    const raw = values[field.id]?.trim();
    const numericValue = raw ? Number(raw) : NaN;
    const choice = field.options?.find((item) => String(item.value) === raw);
    if (!Number.isFinite(numericValue) || (field.options && !choice)) {
      throw new Error(`Enter a valid value for ${field.label}.`);
    }
    return {
      id: field.id, label: field.label, unit: field.unit, quantityKind: field.quantityKind,
      value: choice?.label ?? raw, numericValue, reopenValue: choice ? raw : undefined,
    };
  });
  const result = definition.calculate(Object.fromEntries(inputs.map((input) => [input.id, input.numericValue])));
  return {
    id: createId('run'), createdAt: new Date().toISOString(), calculatorSlug: definition.slug,
    calculatorVersion: definition.equationVersion, ruleVersion: definition.ruleVersion,
    inputs, summary: result.summary, steps: result.steps, warning: result.warning,
    outputs: result.outputs.map((output) => ({ ...output, value: String(output.value) })),
  };
}

export function captureRun(candidate: FormulaRun, baseline: FormulaRun | null): CalculatorCapture {
  const { summary, calculatorVersion, ruleVersion, inputs, outputs, steps, warning } = candidate;
  if (!baseline) return { summary, calculatorVersion, ruleVersion, inputs, outputs, steps, warning };
  return { summary, calculatorVersion, ruleVersion, comparison: { baseline, candidate, rationale: '' } };
}

export function runValues(run: FormulaRun) {
  return Object.fromEntries(run.inputs.map((field) => [field.id, field.reopenValue ?? field.value]));
}

function verifyRun(definition: EngineeringToolDefinition, saved: FormulaRun) {
  if (definition.slug !== saved.calculatorSlug || definition.equationVersion !== saved.calculatorVersion ||
      definition.ruleVersion !== saved.ruleVersion) {
    throw new Error(`Replay unavailable for equation ${saved.calculatorVersion} and rules ${saved.ruleVersion}. The original is in your workspace.`);
  }
  const computed = calculateFormulaRun(definition, runValues(saved));
  const inputsMatch = saved.inputs.length === computed.inputs.length && computed.inputs.every((input) => {
    const original = saved.inputs.find((field) => field.id === input.id);
    return original && input.quantityKind === original.quantityKind && input.unit === original.unit &&
      input.numericValue === original.numericValue && input.value === original.value;
  });
  const outputsMatch = saved.outputs.length === computed.outputs.length && computed.outputs.every((output) => {
    const original = saved.outputs.find((field) => field.id === output.id);
    if (!original || original.quantityKind !== output.quantityKind || original.unit !== output.unit) return false;
    if (original.numericValue === undefined || output.numericValue === undefined) {
      return output.numericValue === original.numericValue && output.value === original.value;
    }
    const tolerance = 1e-12 * Math.max(Math.abs(original.numericValue), Math.abs(output.numericValue));
    return Math.abs(original.numericValue - output.numericValue) <= tolerance && output.value === original.value;
  });
  const stepsMatch = saved.steps.length === computed.steps.length &&
    computed.steps.every((step, index) => step.label === saved.steps[index].label && step.value === saved.steps[index].value);
  if (!inputsMatch || !outputsMatch || !stepsMatch || computed.warning !== saved.warning || computed.summary !== saved.summary) {
    throw new Error('Replay differs from the saved evidence. The original remains available in your workspace.');
  }
  return { ...computed, id: saved.id, createdAt: saved.createdAt };
}

export function replayEvidence(definition: EngineeringToolDefinition, entry: WorkspaceEntry) {
  if (entry.comparison) {
    return {
      baseline: verifyRun(definition, entry.comparison.baseline),
      candidate: verifyRun(definition, entry.comparison.candidate),
    };
  }
  if (!entry.calculatorVersion || !entry.ruleVersion || !entry.inputs || !entry.outputs) {
    throw new Error('This historical result lacks the inputs or version needed for replay.');
  }
  return {
    baseline: null,
    candidate: verifyRun(definition, {
      id: entry.id, createdAt: entry.createdAt, calculatorSlug: entry.calculatorSlug,
      summary: entry.result, calculatorVersion: entry.calculatorVersion, ruleVersion: entry.ruleVersion,
      inputs: entry.inputs, outputs: entry.outputs, steps: entry.steps ?? [], warning: entry.warning,
    }),
  };
}
