export const LEGACY_WORKSPACE_STORAGE_KEY = 'engcalc.workspace.v1';
export const WORKSPACE_STORAGE_KEY = 'engcalc.workspace.v2';
export const WORKSPACE_SCHEMA_VERSION = 2 as const;

export type ReviewStatus = 'draft' | 'ready-for-review' | 'reviewed';

interface Measurement {
  numericValue?: number;
  quantityKind?: string;
}

export interface CalculationInput extends Measurement {
  id: string;
  label: string;
  value: string;
  reopenValue?: string;
  unit?: string;
}

export interface CalculationOutput extends Measurement {
  emphasis?: boolean;
  id?: string;
  label: string;
  value: string;
  unit?: string;
}

export interface CalculationStep {
  label: string;
  value: string;
}

export interface FormulaRun {
  id: string;
  createdAt: string;
  calculatorSlug: string;
  calculatorVersion: string;
  ruleVersion: string;
  summary: string;
  inputs: CalculationInput[];
  outputs: CalculationOutput[];
  steps: CalculationStep[];
  warning?: string;
}

export interface SavedComparison {
  baseline: FormulaRun;
  candidate: FormulaRun;
  rationale: string;
  alternative?: string;
}

export interface CalculationEvidence {
  ruleVersion?: string;
  comparison?: SavedComparison;
  inputs?: CalculationInput[];
  outputs?: CalculationOutput[];
  steps?: CalculationStep[];
  warning?: string;
  mode?: string;
  calculatorVersion?: string;
}

export interface CalculatorCapture extends CalculationEvidence {
  summary: string;
}

export interface WorkspaceEntry extends CalculationEvidence {
  id: string;
  calculatorSlug: string;
  calculatorTitle: string;
  result: string;
  formula: string;
  note: string;
  reviewStatus?: ReviewStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface WorkspaceWorkflowItem {
  id: string;
  calculatorSlug: string;
  title: string;
  purpose: string;
  optional?: boolean;
  evidenceId?: string;
  stale?: boolean;
}

export interface WorkspaceRevision {
  id: string;
  archivedAt: string;
  snapshot: Omit<WorkspaceProject, 'reviewHistory'>;
}

export interface WorkspaceProject {
  reviewHistory?: WorkspaceRevision[];
  id: string;
  name: string;
  description: string;
  status?: ReviewStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  workflow?: WorkspaceWorkflowItem[];
  createdAt: string;
  updatedAt: string;
  entries: WorkspaceEntry[];
}

export interface WorkspaceDocument {
  schemaVersion: typeof WORKSPACE_SCHEMA_VERSION;
  activeProjectId: string;
  updatedAt: string;
  projects: WorkspaceProject[];
}

export interface CalculationSnapshot extends CalculationEvidence {
  calculatorSlug: string;
  calculatorTitle: string;
  result: string;
  formula: string;
}

export type AddCalculationResult =
  | { ok: true; document: WorkspaceDocument }
  | {
      ok: false;
      document: WorkspaceDocument;
      reason: 'project-not-found' | 'project-capacity-reached' | 'invalid-evidence';
    };

export interface WorkspaceMergeResult {
  document: WorkspaceDocument;
  importedCount: number;
  skippedCount: number;
}

export interface WorkspaceTemplate {
  id: string;
  name: string;
  description: string;
  audience: string;
  workflow: Omit<WorkspaceWorkflowItem, 'id'>[];
}

export const workspaceTemplates: WorkspaceTemplate[] = [
  {
    id: 'sensor-adc-front-end',
    name: 'Sensor + ADC front end',
    description: 'Document scaling, filtering, and digitisation for a sensor input from source to ADC code.',
    audience: 'Embedded and instrumentation design',
    workflow: [
      { calculatorSlug: 'voltage-divider-calculator', title: 'Scale the sensor signal', purpose: 'Choose a loaded, tolerance-aware divider or document why one is not needed.' },
      { calculatorSlug: 'rc-low-pass-filter-designer', title: 'Set the analogue bandwidth', purpose: 'Record the anti-alias or noise-filter corner and attenuation.' },
      { calculatorSlug: 'adc-resolution-calculator', title: 'Check ADC resolution', purpose: 'Convert the reference and bit depth into LSB size and ideal code.' },
      { calculatorSlug: 'op-amp-gain-checker', title: 'Check the amplifier stage', purpose: 'Verify gain, bandwidth, slew rate, and output range.', optional: true },
    ],
  },
  {
    id: 'battery-power-budget',
    name: 'Battery power budget',
    description: 'Build a traceable energy and loss budget from the load back to the battery.',
    audience: 'Portable and off-grid electronics',
    workflow: [
      { calculatorSlug: 'power-calculator', title: 'Establish load power', purpose: 'Capture the nominal and worst-case load assumptions.' },
      { calculatorSlug: 'battery-runtime-calculator', title: 'Estimate usable runtime', purpose: 'Apply depth-of-discharge and conversion-efficiency margins.' },
      { calculatorSlug: 'dc-wire-voltage-drop-designer', title: 'Size the supply cable', purpose: 'Check round-trip voltage drop at operating temperature.' },
      { calculatorSlug: 'pcb-trace-voltage-drop-calculator', title: 'Check board copper loss', purpose: 'Record resistance, drop, and dissipation through the PCB path.', optional: true },
    ],
  },
  {
    id: 'regulator-thermal-review',
    name: 'Regulator + thermal review',
    description: 'Capture rail requirements, conversion loss, and the resulting thermal margin.',
    audience: 'Power electronics design review',
    workflow: [
      { calculatorSlug: 'power-calculator', title: 'Define rail demand', purpose: 'Document voltage, current, and output power.' },
      { calculatorSlug: 'regulator-thermal-designer', title: 'Estimate regulator temperature', purpose: 'Check loss, junction temperature, and required thermal resistance.' },
      { calculatorSlug: 'pcb-trace-voltage-drop-calculator', title: 'Check delivery loss', purpose: 'Estimate copper drop between the regulator and the load.' },
      { calculatorSlug: 'led-resistor-designer', title: 'Check indicator load', purpose: 'Include status LED current and resistor dissipation.', optional: true },
    ],
  },
  {
    id: 'three-phase-load-review',
    name: 'Three-phase load review',
    description: 'Record a balanced-load power estimate and the electrical assumptions behind it.',
    audience: 'Industrial equipment estimation',
    workflow: [
      { calculatorSlug: 'three-phase-power-calculator', title: 'Calculate line power', purpose: 'Record kW, kVA, kVAr, power factor, and efficiency.' },
      { calculatorSlug: 'energy-calculator', title: 'Estimate energy use', purpose: 'Convert the operating duty into an energy estimate.' },
      { calculatorSlug: 'frequency-calculator', title: 'Record operating frequency', purpose: 'Capture frequency-related operating assumptions.', optional: true },
    ],
  },
];

const MAX_PROJECTS = 100;
const MAX_ENTRIES_PER_PROJECT = 1_000;
const MAX_EVIDENCE_ITEMS = 100;
const CALCULATOR_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const INPUT_ID_RE = /^[a-zA-Z][a-zA-Z0-9_-]{0,99}$/;

export function createId(prefix: string) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function isoNow() {
  return new Date().toISOString();
}

function workflowForTemplate(template: WorkspaceTemplate): WorkspaceWorkflowItem[] {
  return template.workflow.map((item) => ({ ...item, id: createId('workflow') }));
}

export function createWorkspaceProject(name = 'My first design', template?: WorkspaceTemplate): WorkspaceProject {
  const timestamp = isoNow();
  return {
    id: createId('project'),
    name: template?.name || name,
    description: template?.description || 'Collect related calculations, assumptions, and design decisions here.',
    status: 'draft',
    workflow: template ? workflowForTemplate(template) : undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
    entries: [],
  };
}

export function createWorkspaceDocument(): WorkspaceDocument {
  const project = createWorkspaceProject();
  return {
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    activeProjectId: project.id,
    updatedAt: project.updatedAt,
    projects: [project],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isShortString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length <= maxLength;
}

function isOptionalShortString(value: unknown, maxLength: number) {
  return value === undefined || isShortString(value, maxLength);
}

function isIsoDate(value: unknown): value is string {
  return isShortString(value, 64) && Number.isFinite(Date.parse(value));
}

function isOptionalIsoDate(value: unknown) {
  return value === undefined || isIsoDate(value);
}

function isReviewStatus(value: unknown): value is ReviewStatus {
  return value === 'draft' || value === 'ready-for-review' || value === 'reviewed';
}

function isOptionalReviewStatus(value: unknown) {
  return value === undefined || isReviewStatus(value);
}

function isIdentifier(value: unknown): value is string {
  return isShortString(value, 100) && /^[a-zA-Z0-9_-]+$/.test(value);
}

function uniqueIds(items: { id?: string }[]) {
  return items.every((item) => isIdentifier(item.id)) && new Set(items.map((item) => item.id)).size === items.length;
}

function hasValidMeasurement(value: Record<string, unknown>) {
  return (value.numericValue === undefined || Number.isFinite(value.numericValue)) &&
    isOptionalShortString(value.quantityKind, 100);
}

function isCalculationInput(value: unknown): value is CalculationInput {
  if (!isRecord(value)) return false;
  return hasValidMeasurement(value) && isShortString(value.id, 100) && INPUT_ID_RE.test(value.id) && isShortString(value.label, 160) && isShortString(value.value, 500) && isOptionalShortString(value.reopenValue, 500) && isOptionalShortString(value.unit, 40);
}

function isCalculationOutput(value: unknown): value is CalculationOutput {
  if (!isRecord(value)) return false;
  return hasValidMeasurement(value) && (value.id === undefined || isIdentifier(value.id)) && isShortString(value.label, 160) && isShortString(value.value, 1_000) && isOptionalShortString(value.unit, 40);
}

function isCalculationStep(value: unknown): value is CalculationStep {
  if (!isRecord(value)) return false;
  return isShortString(value.label, 160) && isShortString(value.value, 2_000);
}

function isOptionalEvidenceArray<T>(value: unknown, guard: (item: unknown) => item is T) {
  return value === undefined || (Array.isArray(value) && value.length <= MAX_EVIDENCE_ITEMS && value.every(guard));
}

function isFormulaRun(value: unknown, slug: string): value is FormulaRun {
  if (!isRecord(value) || value.calculatorSlug !== slug || !isIdentifier(value.id) || !isIsoDate(value.createdAt)) return false;
  return isShortString(value.calculatorVersion, 100) && Boolean(value.calculatorVersion) &&
    isShortString(value.ruleVersion, 100) && Boolean(value.ruleVersion) &&
    isShortString(value.summary, 4000) && isOptionalShortString(value.warning, 4000) &&
    Array.isArray(value.inputs) && value.inputs.length > 0 && value.inputs.length <= MAX_EVIDENCE_ITEMS &&
    value.inputs.every(isCalculationInput) && uniqueIds(value.inputs) &&
    value.inputs.every((field) => field.quantityKind && Number.isFinite(field.numericValue)) &&
    Array.isArray(value.outputs) && value.outputs.length > 0 && value.outputs.length <= MAX_EVIDENCE_ITEMS &&
    value.outputs.every(isCalculationOutput) && uniqueIds(value.outputs) && value.outputs.every((field) => field.quantityKind) &&
    Array.isArray(value.steps) && value.steps.length <= MAX_EVIDENCE_ITEMS && value.steps.every(isCalculationStep);
}

function isValidComparison(value: unknown, slug: string): value is SavedComparison {
  return isRecord(value) && isFormulaRun(value.baseline, slug) && isFormulaRun(value.candidate, slug) &&
    value.baseline.id !== value.candidate.id && isShortString(value.rationale, 4000) &&
    Boolean(value.rationale.trim()) && isOptionalShortString(value.alternative, 4000);
}

function isWorkspaceEntry(value: unknown): value is WorkspaceEntry {
  if (!isRecord(value)) return false;
  return (
    isShortString(value.id, 100) &&
    isShortString(value.calculatorSlug, 120) &&
    CALCULATOR_SLUG_RE.test(value.calculatorSlug) &&
    isShortString(value.calculatorTitle, 160) &&
    isShortString(value.result, 4_000) &&
    isShortString(value.formula, 1_000) &&
    isShortString(value.note, 4_000) &&
    isOptionalEvidenceArray(value.inputs, isCalculationInput) &&
    isOptionalEvidenceArray(value.outputs, isCalculationOutput) &&
    isOptionalEvidenceArray(value.steps, isCalculationStep) &&
    isOptionalShortString(value.warning, 4_000) &&
    isOptionalShortString(value.mode, 100) &&
    isOptionalShortString(value.calculatorVersion, 100) &&
    isOptionalShortString(value.ruleVersion, 100) &&
    (value.comparison === undefined || (isValidComparison(value.comparison, value.calculatorSlug) &&
      value.comparison.candidate.summary === value.result &&
      value.comparison.candidate.calculatorVersion === value.calculatorVersion &&
      value.comparison.candidate.ruleVersion === value.ruleVersion)) &&
    isOptionalReviewStatus(value.reviewStatus) &&
    isOptionalShortString(value.reviewedBy, 160) &&
    isOptionalIsoDate(value.reviewedAt) &&
    isIsoDate(value.createdAt)
  );
}

function isWorkflowItem(value: unknown): value is WorkspaceWorkflowItem {
  if (!isRecord(value)) return false;
  return (
    isShortString(value.id, 100) &&
    isShortString(value.calculatorSlug, 120) &&
    CALCULATOR_SLUG_RE.test(value.calculatorSlug) &&
    isShortString(value.title, 160) &&
    isShortString(value.purpose, 1_000) &&
    (value.evidenceId === undefined || isIdentifier(value.evidenceId)) &&
    (value.stale === undefined || (typeof value.stale === 'boolean' && Boolean(value.evidenceId))) &&
    (value.optional === undefined || typeof value.optional === 'boolean')
  );
}

function isWorkspaceProject(value: unknown, archived = false): value is WorkspaceProject {
  if (!isRecord(value) || !Array.isArray(value.entries)) return false;
  return (
    isShortString(value.id, 100) &&
    isShortString(value.name, 120) &&
    isShortString(value.description, 1_000) &&
    isOptionalReviewStatus(value.status) &&
    isOptionalShortString(value.reviewedBy, 160) &&
    isOptionalIsoDate(value.reviewedAt) &&
    (value.workflow === undefined || (Array.isArray(value.workflow) && value.workflow.length <= 30 && value.workflow.every(isWorkflowItem))) &&
    isIsoDate(value.createdAt) &&
    isIsoDate(value.updatedAt) &&
    value.entries.length <= MAX_ENTRIES_PER_PROJECT &&
    value.entries.every(isWorkspaceEntry) && uniqueIds(value.entries) &&
    (!Array.isArray(value.workflow) || (uniqueIds(value.workflow) &&
      value.workflow.every((item) => !item.evidenceId || (value.entries as WorkspaceEntry[]).some(
        (entry) => entry.id === item.evidenceId && entry.calculatorSlug === item.calculatorSlug,
      )))) &&
    (value.reviewHistory === undefined || (!archived && Array.isArray(value.reviewHistory) &&
      value.reviewHistory.every((revision) => isRecord(revision) && isIdentifier(revision.id) &&
        isIsoDate(revision.archivedAt) && isWorkspaceProject(revision.snapshot, true)) && uniqueIds(value.reviewHistory)))
  );
}

export function isWorkspaceDocument(value: unknown): value is WorkspaceDocument {
  if (!isRecord(value) || !Array.isArray(value.projects)) return false;
  if (
    value.schemaVersion !== WORKSPACE_SCHEMA_VERSION ||
    !isShortString(value.activeProjectId, 100) ||
    !isIsoDate(value.updatedAt) ||
    value.projects.length === 0 ||
    value.projects.length > MAX_PROJECTS ||
    !value.projects.every((project) => isWorkspaceProject(project)) ||
    !uniqueIds(value.projects) || !uniqueIds(value.projects.flatMap((project) => project.entries))
  ) {
    return false;
  }
  return value.projects.some((project) => project.id === value.activeProjectId);
}

// Migrate only known document formats. Legacy text is left exactly as captured.
export function parseWorkspaceDocument(value: unknown): WorkspaceDocument | null {
  if (isWorkspaceDocument(value)) return value;
  if (!isRecord(value) || value.schemaVersion !== 1) return null;
  const migrated = { ...value, schemaVersion: WORKSPACE_SCHEMA_VERSION };
  if (!isWorkspaceDocument(migrated)) return null;
  return {
    ...migrated,
    projects: migrated.projects.map((project) => project.workflow?.length
      ? reviseProject(project, { ...project, workflow: project.workflow.map((item) => ({ ...item, evidenceId: undefined, stale: undefined })) }, migrated.updatedAt, true)
      : project),
  };
}

export function parseWorkspaceBackup(value: unknown): WorkspaceDocument | null {
  if (isRecord(value) && value.schemaVersion === undefined && isWorkspaceProject(value)) {
    const document = projectDocument(value);
    return isWorkspaceDocument(document) ? document : null;
  }
  return parseWorkspaceDocument(value);
}

export function projectDocument(project: WorkspaceProject): WorkspaceDocument {
  return { schemaVersion: WORKSPACE_SCHEMA_VERSION, projects: [project], activeProjectId: project.id, updatedAt: project.updatedAt };
}

export interface WorkspaceRead {
  document: WorkspaceDocument | null;
  recovery?: string;
  original?: string;
  message?: string;
}

export function loadWorkspace(): WorkspaceRead {
  if (typeof window === 'undefined') return { document: null };
  let raw: string | null = null;
  try {
    const storage = window.localStorage;
    const current = storage.getItem(WORKSPACE_STORAGE_KEY);
    const original = storage.getItem(LEGACY_WORKSPACE_STORAGE_KEY) ?? undefined;
    raw = current ?? original ?? null;
    const document = raw === null ? createWorkspaceDocument() : parseWorkspaceDocument(JSON.parse(raw));
    if (!document) return { document: null, recovery: raw ?? undefined, original, message: 'Unknown workspace version or invalid evidence. Download the original for recovery.' };
    // One atomic write to a new key. The v1 backup is never overwritten.
    if (current === null) storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(document));
    return { document, original };
  } catch {
    return { document: null, recovery: raw ?? undefined, message: 'Local storage could not be read or updated. Your existing data has been preserved.' };
  }
}

export function readWorkspace(): WorkspaceDocument {
  const result = loadWorkspace();
  if (!result.document) throw new Error(result.message || 'Workspace unavailable.');
  return result.document;
}

export function persistWorkspace(storage: Storage, document: WorkspaceDocument, expected?: WorkspaceDocument) {
  if (!isWorkspaceDocument(document)) return false;
  try {
    const current = storage.getItem(WORKSPACE_STORAGE_KEY);
    if (current !== null) {
      const stored = parseWorkspaceDocument(JSON.parse(current));
      if (!stored || (expected && JSON.stringify(stored) !== JSON.stringify(expected))) return false;
    } else if (expected || storage.getItem(LEGACY_WORKSPACE_STORAGE_KEY) !== null) {
      return false;
    }
    storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(document));
    return true;
  } catch {
    return false;
  }
}

export function writeWorkspace(document: WorkspaceDocument, expected?: WorkspaceDocument) {
  if (typeof window === 'undefined') return false;
  try {
    if (!persistWorkspace(window.localStorage, document, expected)) return false;
    window.dispatchEvent(new CustomEvent('engcalc:workspace-updated'));
    return true;
  } catch {
    return false;
  }
}

export function addProject(document: WorkspaceDocument, name?: string, template?: WorkspaceTemplate): WorkspaceDocument {
  if (document.projects.length >= MAX_PROJECTS) return document;
  const project = createWorkspaceProject(name || `Design ${document.projects.length + 1}`, template);
  return {
    ...document,
    activeProjectId: project.id,
    updatedAt: project.updatedAt,
    projects: [...document.projects, project],
  };
}

function copyProject(source: WorkspaceProject, suffix: 'copy' | 'imported', timestamp: string): WorkspaceProject {
  const entryIds = new Map(source.entries.map((entry) => [entry.id, createId('calculation')]));
  return {
    ...source,
    id: createId('project'),
    name: `${source.name} (${suffix})`.slice(0, 120),
    status: 'draft',
    reviewedBy: undefined,
    reviewedAt: undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
    workflow: source.workflow?.map((item) => ({
      ...item,
      id: createId('workflow'),
      evidenceId: item.evidenceId ? entryIds.get(item.evidenceId) : undefined,
    })),
    entries: source.entries.map((entry) => ({
      ...entry,
      id: entryIds.get(entry.id)!,
      reviewStatus: 'draft',
      reviewedBy: undefined,
      reviewedAt: undefined,
    })),
  };
}

export function duplicateProject(document: WorkspaceDocument, projectId: string): WorkspaceDocument {
  if (document.projects.length >= MAX_PROJECTS) return document;
  const source = document.projects.find((project) => project.id === projectId);
  if (!source) return document;
  const timestamp = isoNow();
  const duplicate = copyProject(source, 'copy', timestamp);
  return { ...document, activeProjectId: duplicate.id, updatedAt: timestamp, projects: [...document.projects, duplicate] };
}

export function hasRequiredEvidence(project: WorkspaceProject) {
  return project.workflow?.every((item) => item.optional || isWorkflowItemComplete(project, item)) ?? true;
}

export function reviseProject(
  previous: WorkspaceProject,
  next: WorkspaceProject,
  updatedAt = isoNow(),
  migration = false,
): WorkspaceProject {
  const entries = new Map(next.entries.map((entry) => [entry.id, entry]));
  const edited = new Set(previous.entries.filter((entry) => {
    const current = entries.get(entry.id);
    if (!current || current === entry) return !current;
    // A change in review metadata alone must still allow a reviewer to mark a check complete.
    const comparable = { ...current, reviewStatus: entry.reviewStatus, reviewedAt: entry.reviewedAt, reviewedBy: entry.reviewedBy };
    return JSON.stringify(comparable) !== JSON.stringify(entry);
  }).map((entry) => entry.id));
  let upstreamChanged = false;
  const workflow = next.workflow?.map((item) => {
    const old = previous.workflow?.find((step) => step.id === item.id);
    const evidenceId = item.evidenceId && entries.has(item.evidenceId) ? item.evidenceId : undefined;
    const changed = old?.evidenceId !== evidenceId || (old?.stale && !item.stale) || Boolean(evidenceId && edited.has(evidenceId));
    const stale = evidenceId && (upstreamChanged || item.stale || edited.has(evidenceId)) ? true : undefined;
    if (changed) upstreamChanged = true;
    if (stale && evidenceId) edited.add(evidenceId);
    return { ...item, evidenceId, stale };
  });
  const material = migration || previous.name !== next.name || previous.description !== next.description ||
    previous.entries !== next.entries || JSON.stringify(previous.workflow) !== JSON.stringify(workflow);
  const leavingReview = previous.status === 'reviewed' && next.status !== 'reviewed';
  if (!material && !leavingReview) return { ...next, updatedAt };

  const revised: WorkspaceProject = { ...next, workflow, updatedAt, status: material ? 'draft' : next.status, reviewedAt: undefined, reviewedBy: undefined };
  const reviewedEntryChanged = previous.entries.some((entry) =>
    entry.reviewStatus === 'reviewed' && (edited.has(entry.id) || entries.get(entry.id)?.reviewStatus !== 'reviewed'));
  if (previous.status === 'reviewed' || reviewedEntryChanged) {
    const snapshot = { ...previous };
    delete snapshot.reviewHistory;
    revised.reviewHistory = [{
      id: migration ? 'legacy-review' : createId('revision'),
      archivedAt: updatedAt,
      snapshot: structuredClone(snapshot),
    }, ...(previous.reviewHistory ?? [])];
  }
  revised.entries = next.entries.map((entry) => edited.has(entry.id)
    ? { ...entry, reviewStatus: 'draft', reviewedBy: undefined, reviewedAt: undefined }
    : entry);
  return revised;
}

export function linkWorkflowEvidence(project: WorkspaceProject, stepId: string, evidenceId?: string) {
  const step = project.workflow?.find((item) => item.id === stepId);
  if (!step || (evidenceId && !project.entries.some((entry) =>
    entry.id === evidenceId && entry.calculatorSlug === step.calculatorSlug))) {
    throw new Error('Choose evidence from the matching calculator in this project.');
  }
  return {
    ...project,
    workflow: project.workflow?.map((item) => item.id === stepId ? { ...item, evidenceId, stale: undefined } : item),
  };
}

function clipEvidence(snapshot: CalculationSnapshot): CalculationEvidence {
  return {
    ruleVersion: snapshot.ruleVersion,
    comparison: snapshot.comparison ? structuredClone(snapshot.comparison) : undefined,
    inputs: snapshot.inputs?.slice(0, MAX_EVIDENCE_ITEMS).map((input) => ({
      quantityKind: input.quantityKind,
      numericValue: input.numericValue,
      id: input.id.slice(0, 100),
      label: input.label.slice(0, 160),
      value: input.value.slice(0, 500),
      reopenValue: input.reopenValue?.slice(0, 500),
      unit: input.unit?.slice(0, 40),
    })),
    outputs: snapshot.outputs?.slice(0, MAX_EVIDENCE_ITEMS).map((output) => ({
      id: output.id,
      quantityKind: output.quantityKind,
      numericValue: output.numericValue,
      label: output.label.slice(0, 160),
      value: output.value.slice(0, 1_000),
      unit: output.unit?.slice(0, 40),
    })),
    steps: snapshot.steps?.slice(0, MAX_EVIDENCE_ITEMS).map((step) => ({
      label: step.label.slice(0, 160),
      value: step.value.slice(0, 2_000),
    })),
    warning: snapshot.warning?.slice(0, 4_000),
    mode: snapshot.mode?.slice(0, 100),
    calculatorVersion: snapshot.calculatorVersion?.slice(0, 100),
  };
}

export function tryAddCalculation(
  document: WorkspaceDocument,
  snapshot: CalculationSnapshot,
  projectId = document.activeProjectId,
): AddCalculationResult {
  const targetProject = document.projects.find((project) => project.id === projectId);
  if (!targetProject) {
    return { ok: false, document, reason: 'project-not-found' };
  }
  if (targetProject.entries.length >= MAX_ENTRIES_PER_PROJECT) {
    return { ok: false, document, reason: 'project-capacity-reached' };
  }

  const timestamp = isoNow();
  const entry: WorkspaceEntry = {
    id: createId('calculation'),
    calculatorSlug: snapshot.calculatorSlug.slice(0, 120),
    calculatorTitle: snapshot.calculatorTitle.slice(0, 160),
    result: snapshot.result.slice(0, 4_000),
    formula: snapshot.formula.slice(0, 1_000),
    note: '',
    reviewStatus: 'draft',
    ...clipEvidence(snapshot),
    createdAt: timestamp,
  };

  if (!isWorkspaceEntry(entry)) return { ok: false, document, reason: 'invalid-evidence' };

  const projects = document.projects.map((project) => {
    if (project.id !== projectId) {
      return project;
    }
    return reviseProject(project, { ...project, entries: [entry, ...project.entries] }, timestamp);
  });

  return {
    ok: true,
    document: { ...document, activeProjectId: projectId, updatedAt: timestamp, projects },
  };
}

export function addCalculation(
  document: WorkspaceDocument,
  snapshot: CalculationSnapshot,
  projectId = document.activeProjectId,
): WorkspaceDocument {
  return tryAddCalculation(document, snapshot, projectId).document;
}

export function mergeWorkspaceDocumentsWithResult(
  current: WorkspaceDocument,
  imported: WorkspaceDocument,
): WorkspaceMergeResult {
  const available = Math.max(0, MAX_PROJECTS - current.projects.length);
  if (available === 0) {
    return { document: current, importedCount: 0, skippedCount: imported.projects.length };
  }
  const timestamp = isoNow();
  const projects = imported.projects.slice(0, available).map((project) => copyProject(project, 'imported', timestamp));
  if (projects.length === 0) {
    return { document: current, importedCount: 0, skippedCount: 0 };
  }
  return {
    document: {
      ...current,
      activeProjectId: projects[0].id,
      updatedAt: timestamp,
      projects: [...current.projects, ...projects],
    },
    importedCount: projects.length,
    skippedCount: Math.max(0, imported.projects.length - projects.length),
  };
}

export function mergeWorkspaceDocuments(current: WorkspaceDocument, imported: WorkspaceDocument): WorkspaceDocument {
  return mergeWorkspaceDocumentsWithResult(current, imported).document;
}

export function createReopenUrl(entry: WorkspaceEntry) {
  const params = new URLSearchParams();
  if (entry.comparison || entry.ruleVersion) {
    params.set('evidence', entry.id);
    return `/${entry.calculatorSlug}?${params}`;
  }
  for (const input of entry.inputs || []) params.set(input.id, input.reopenValue ?? input.value);
  if (entry.mode) params.set('mode', entry.mode);
  const query = params.toString();
  return `/${entry.calculatorSlug}${query ? `?${query}` : ''}`;
}

export function isWorkflowItemComplete(project: WorkspaceProject, item: WorkspaceWorkflowItem) {
  return Boolean(item.evidenceId && !item.stale &&
    project.entries.some((entry) => entry.id === item.evidenceId && entry.calculatorSlug === item.calculatorSlug));
}

export function escapeCsv(value: string) {
  // Quoting is not enough to prevent spreadsheet formula execution. Prefix
  // formula-like cells so a shared export remains text when opened in Excel,
  // Numbers, or Google Sheets.
  const firstVisibleCharacter = value.trimStart().charAt(0);
  const safeValue = ['=', '+', '-', '@'].includes(firstVisibleCharacter) ? `'${value}` : value;
  return `"${safeValue.replaceAll('"', '""')}"`;
}

function evidenceLine(entry: CalculationEvidence, key: 'inputs' | 'outputs' | 'steps') {
  const items = entry[key] || [];
  return items.map((item) => {
    if ('unit' in item && typeof item.unit === 'string') {
      return `${item.label}: ${item.value} ${item.unit}`;
    }
    return `${item.label}: ${item.value}`;
  }).join('\n');
}

export function projectToCsv(project: WorkspaceProject) {
  const header = ['Created', 'Review status', 'Calculator', 'Inputs', 'Formula', 'Result', 'Outputs', 'Steps', 'Warnings', 'Notes', 'Entry', 'Case', 'Run ID', 'Equation version', 'Rule version', 'Rationale', 'Alternative'];
  const rows = project.entries.flatMap((entry) => {
    const comparison = entry.comparison;
    const runs = comparison ? [comparison.baseline, comparison.candidate] : [entry];
    return runs.map((run, index) => [
      run.createdAt, entry.reviewStatus || 'draft', entry.calculatorTitle,
      evidenceLine(run, 'inputs'), entry.formula, 'summary' in run ? run.summary : entry.result,
      evidenceLine(run, 'outputs'), evidenceLine(run, 'steps'), run.warning || '', entry.note, entry.id,
      comparison ? (index === 0 ? 'Baseline' : 'Candidate') : 'Single',
      run.id, run.calculatorVersion ?? '', run.ruleVersion ?? '', comparison?.rationale ?? '', comparison?.alternative ?? '',
    ]);
  });
  return [header, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
}

export function safeFileName(value: string) {
  const normalized = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return normalized || 'engineering-project';
}
