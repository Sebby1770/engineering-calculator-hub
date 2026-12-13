import assert from 'node:assert/strict';
import test from 'node:test';
import { engineeringToolDefinitions } from '../src/data/professionalCalculators.ts';
import { disciplineEngineeringTools } from '../src/data/disciplineCalculators.ts';
import { calculateFormulaRun, captureRun, replayEvidence } from '../src/lib/formulaRuns.ts';
import {
  addCalculation, addProject, createReopenUrl, createWorkspaceDocument, duplicateProject,
  hasRequiredEvidence, isWorkspaceDocument, isWorkflowItemComplete, linkWorkflowEvidence,
  mergeWorkspaceDocuments, parseWorkspaceBackup, projectToCsv, reviseProject, workspaceTemplates,
  LEGACY_WORKSPACE_STORAGE_KEY, WORKSPACE_STORAGE_KEY, loadWorkspace, writeWorkspace,
} from '../src/lib/workspace.ts';

const tools = [...engineeringToolDefinitions, ...disciplineEngineeringTools];

function savePair(tool, changes = {}) {
  const values = Object.fromEntries(tool.fields.map((field) => [field.id, String(field.defaultValue)]));
  const baseline = calculateFormulaRun(tool, values);
  const candidate = calculateFormulaRun(tool, { ...values, ...changes });
  const capture = captureRun(candidate, baseline);
  capture.comparison.rationale = 'Evaluate the proposed change';
  capture.comparison.alternative = 'Retain the baseline';
  const document = addCalculation(createWorkspaceDocument(), {
    ...capture, calculatorSlug: tool.slug, calculatorTitle: tool.slug, formula: 'f(x)', result: capture.summary,
  });
  return { document, baseline, candidate };
}

test('all 30 formula tools round-trip both runs through JSON with exact IDs and values', () => {
  assert.equal(tools.length, 30);
  for (const tool of tools) {
    const { document, baseline, candidate } = savePair(tool);
    const restored = parseWorkspaceBackup(JSON.parse(JSON.stringify(document)));
    const entry = restored.projects[0].entries[0];
    assert.ok(entry, tool.slug);
    const replay = replayEvidence(tool, entry);
    assert.deepEqual(replay.baseline, baseline);
    assert.deepEqual(replay.candidate, candidate);
    assert.match(createReopenUrl(entry), /^\/[\w-]+\?evidence=[\w-]+$/);
    assert.equal(entry.comparison.rationale, 'Evaluate the proposed change');
    assert.equal(entry.comparison.alternative, 'Retain the baseline');
  }
});

test('saved candidate edits preserve baseline, raw changes, run IDs and both warnings in exports', () => {
  const tool = tools.find((item) => item.slug === 'simply-supported-beam-calculator');
  const { document, baseline, candidate } = savePair(tool, { loadN: '20000' });
  const project = document.projects[0];
  const entry = project.entries[0];
  const run = entry.comparison.baseline;
  assert.notEqual(run.summary, candidate.summary);
  baseline.inputs[0].value = 'changed after saving';
  assert.notEqual(run.inputs[0].value, baseline.inputs[0].value);
  run.warning = 'Warning for the original case';
  entry.comparison.candidate.warning = 'Warning for the proposed case';
  const csv = projectToCsv(project);
  for (const text of [run.id, candidate.id, run.warning, entry.comparison.candidate.warning, entry.comparison.rationale]) {
    assert.ok(csv.includes(text), text);
  }
  assert.throws(() => replayEvidence(tool, entry), /differs/);
  run.calculatorVersion = 'unsupported';
  assert.throws(() => replayEvidence(tool, entry), /unavailable/);
  run.id = candidate.id;
  assert.equal(isWorkspaceDocument(document), false);
});

test('workflow links select exact evidence, remap on copy and go stale after an upstream change', () => {
  const template = workspaceTemplates[0];
  let document = addProject(createWorkspaceDocument(), undefined, template);
  for (const step of template.workflow) {
    document = addCalculation(document, { calculatorSlug: step.calculatorSlug, calculatorTitle: step.title, formula: 'x', result: '1' });
  }
  let project = document.projects[1];
  const [first] = project.workflow;
  assert.equal(isWorkflowItemComplete(project, first), false);
  assert.throws(() => linkWorkflowEvidence(project, first.id, project.entries[0].id), /matching/);
  for (const step of project.workflow) {
    const entry = project.entries.find((item) => item.calculatorSlug === step.calculatorSlug);
    project = reviseProject(project, linkWorkflowEvidence(project, step.id, entry.id));
  }
  assert.equal(hasRequiredEvidence(project), true);
  project = { ...project, status: 'reviewed', reviewedBy: 'Reviewer', reviewedAt: project.updatedAt };
  document.projects[1] = project;
  const duplicated = duplicateProject(document, project.id);
  const imported = mergeWorkspaceDocuments(createWorkspaceDocument(), document);
  for (const copied of [duplicated.projects.at(-1), imported.projects.at(-1)]) {
    assert.equal(hasRequiredEvidence(copied), true);
    assert.notEqual(copied.workflow[0].evidenceId, project.workflow[0].evidenceId);
    assert.equal(copied.status, 'draft');
  }
  const revised = reviseProject(project, { ...project, entries: project.entries.filter((entry) => entry.id !== project.workflow[0].evidenceId) });
  assert.equal(revised.status, 'draft');
  assert.equal(revised.reviewedBy, undefined);
  assert.equal(revised.reviewHistory[0].snapshot.reviewedBy, 'Reviewer');
  assert.equal(revised.reviewHistory[0].snapshot.entries.length, project.entries.length);
  assert.equal(revised.workflow[0].evidenceId, undefined);
  assert.equal(revised.workflow[1].stale, true);
  assert.equal(hasRequiredEvidence(revised), false);
  assert.equal(isWorkspaceDocument({ ...document, projects: [revised] }), true);
  revised.workflow[0].evidenceId = 'missing';
  assert.equal(isWorkspaceDocument({ ...document, projects: [revised] }), false);
});

test('legacy migration preserves text and original backup, refusing unsupported, corrupt or stale writes', (t) => {
  const legacy = addCalculation(createWorkspaceDocument(), {
    calculatorSlug: 'ohms-law-calculator', calculatorTitle: 'Ohm', result: '  1.00200 V\n', formula: 'V = IR',
  });
  legacy.schemaVersion = 1;
  const raw = JSON.stringify(legacy);
  const store = new Map([[LEGACY_WORKSPACE_STORAGE_KEY, raw]]);
  let fail = true;
  const localStorage = {
    getItem(key) { return store.get(key) ?? null; },
    setItem(key, data) {
      if (fail) throw new Error('quota');
      store.set(key, data);
    },
  };
  const previous = globalThis.window;
  globalThis.window = { localStorage, dispatchEvent() {} };
  t.after(() => { globalThis.window = previous; });
  assert.equal(loadWorkspace().recovery, raw);
  assert.equal(store.size, 1);
  fail = false;
  const { document, original } = loadWorkspace();
  assert.equal(document.schemaVersion, 2);
  assert.equal(document.projects[0].entries[0].result, '  1.00200 V\n');
  assert.equal(original, raw);
  const left = addProject(document, 'Left');
  const right = addProject(document, 'Right');
  fail = true;
  assert.equal(writeWorkspace(left, document), false);
  assert.deepEqual(loadWorkspace().document, document);
  fail = false;
  assert.equal(writeWorkspace(left, document), true);
  assert.equal(writeWorkspace(right, document), false);
  const merged = mergeWorkspaceDocuments(loadWorkspace().document, right);
  assert.equal(writeWorkspace(merged, left), true);
  assert.deepEqual(loadWorkspace().document.projects.map((p) => p.name), ['My first design', 'Left', 'My first design (imported)', 'Right (imported)']);
  assert.equal(store.get(LEGACY_WORKSPACE_STORAGE_KEY), raw);
  for (const contents of ['malformed{', JSON.stringify({ ...document, schemaVersion: 100 })]) {
    store.set(WORKSPACE_STORAGE_KEY, contents);
    assert.equal(loadWorkspace().recovery, contents);
    assert.equal(writeWorkspace(left), false);
    assert.equal(store.get(WORKSPACE_STORAGE_KEY), contents);
  }
});
