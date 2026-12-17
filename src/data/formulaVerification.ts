import { disciplineEngineeringTools } from './disciplineCalculators.ts';
import { engineeringToolDefinitions, type EngineeringToolDefinition } from './professionalCalculators.ts';
import { formulaFixtures, type FormulaReference } from './formulaFixtures.ts';
import { activeFormulaFields } from '../lib/formulaInputs.ts';
import type { EngineeringOutput } from '../lib/engineeringCalculations.ts';

const tools = [...disciplineEngineeringTools, ...engineeringToolDefinitions];

function agrees(output: EngineeringOutput, expected: number | string, tolerance: number) {
  if (typeof expected === 'string') return output.numericValue === undefined && output.value === expected;
  const actual = output.numericValue;
  if (actual === undefined || !Number.isFinite(actual) || !Number.isFinite(expected)) return false;
  return Math.abs(actual - expected) <= tolerance * Math.abs(expected);
}

// An exact version match and passing checks are both required, including outside CI.
export function verifyFormula(tool: EngineeringToolDefinition, reference: FormulaReference) {
  if (tool.slug !== reference.slug || tool.equationVersion !== reference.equationVersion ||
      tool.ruleVersion !== reference.ruleVersion || !reference.cases.length) return undefined;

  const cases = [];
  for (const fixture of reference.cases) {
    const { inputs, expected, tolerance } = fixture;
    const fields = activeFormulaFields(tool.fields, inputs);
    if (!Number.isFinite(tolerance) || tolerance < 0 || !Object.keys(expected).length ||
        Object.keys(inputs).length !== fields.length ||
        fields.some((field) => !Number.isFinite(inputs[field.id]) ||
          (field.options && !field.options.some((option) => option.value === inputs[field.id])))) return undefined;
    let outputs: EngineeringOutput[];
    try {
      outputs = tool.calculate({ ...inputs }).outputs;
    } catch {
      return undefined;
    }
    if (outputs.length !== Object.keys(expected).length || new Set(outputs.map((o) => o.id)).size !== outputs.length ||
        outputs.some((output) =>
          !output.id || !output.quantityKind || !Object.hasOwn(expected, output.id) ||
          reference.units[output.id] !== output.unit || !agrees(output, expected[output.id], tolerance),
        )) {
      return undefined;
    }
    cases.push({ ...fixture, outputs });
  }
  return { ...reference, cases };
}

export function getFormulaVerification(slug: string) {
  const tool = tools.find((item) => item.slug === slug);
  const reference = formulaFixtures.find((item) => item.slug === slug);
  return tool && reference ? verifyFormula(tool, reference) : undefined;
}
