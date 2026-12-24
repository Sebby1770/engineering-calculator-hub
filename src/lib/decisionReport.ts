import { contentSha256 } from './designReview.ts';
import { MAX_BUNDLE_BYTES, readProjectBundle } from './projectBundle.ts';
import { reportItems, type ReportItem } from './projectReport.ts';

export const DECISION_FORMAT = 'engcalc.decision.v1';
// A bundle remains a string so "Original bundle" restores whitespace, ordering
// and escapes. Its quoted JSON representation can use twice as many bytes.
export const MAX_DECISION_BYTES = MAX_BUNDLE_BYTES * 2 + 200_000;
export const decisionOptions = {
  draft: 'Draft',
  hold: 'Hold for evidence',
  changes: 'Request changes',
  review: 'Ready for review',
} as const;
export const fieldLimits = { reviewer: 120, notes: 1800, assumptions: 1800 };
export type DecisionFields = {
  outcome: keyof typeof decisionOptions;
  reviewer: string;
  notes: string;
  assumptions: string;
};
export type DecisionRecord = {
  review: DecisionFields;
  createdAt: string;
  choices: number[];
  partial: boolean;
  sha256: string;
};

const invalid = 'Invalid decision file. Keep the original for recovery.';
const wrongChoice = 'The selected cases do not match the project records.';
const oversized = 'Choose a project bundle up to 2 MB or a decision file up to 4.2 MB.';

function requireValid(value: unknown, message = invalid): asserts value {
  if (!value) throw new Error(message);
}
function objectWith<Key extends string>(value: unknown, keys: Key[]): value is Record<Key, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  );
}
function validateReview(review: unknown): asserts review is DecisionFields {
  requireValid(objectWith(review, ['outcome', 'reviewer', 'notes', 'assumptions']));
  requireValid(typeof review.outcome === 'string' && Object.hasOwn(decisionOptions, review.outcome));
  for (const field of Object.keys(fieldLimits) as (keyof typeof fieldLimits)[]) {
    const text = review[field];
    requireValid(typeof text === 'string');
    const plain = field === 'reviewer' ? text : text.replace(/\n/g, '');
    requireValid(
      text.length <= fieldLimits[field] && !/[\p{Cc}\p{Bidi_Control}\p{Cs}]/u.test(plain),
      'Check the length and remove control characters from the review text.',
    );
  }
}

function selection(item: ReportItem, index: unknown) {
  requireValid(
    typeof index === 'number' && Number.isSafeInteger(index) && index >= 0 && index < item.scenarios.length,
    wrongChoice,
  );
  return { kind: item.kind, id: item.id, sha256: item.sha256, index };
}

async function sourceFor(text: string) {
  const bundle = await readProjectBundle(text);
  return { bundle, text, records: reportItems(bundle.plans, bundle.reviews) };
}

export async function encodeDecisionReport(
  bundle: string,
  choices: number[],
  review: DecisionFields,
  partial = false,
) {
  const { records } = await sourceFor(bundle);
  requireValid(Array.isArray(choices) && choices.length === records.length, wrongChoice);
  requireValid(typeof partial === 'boolean');
  validateReview(review);
  const createdAt = new Date().toISOString();
  const cases = records.map((item, i) => selection(item, choices[i]));
  const payload = { format: DECISION_FORMAT, createdAt, bundle, cases, review: { ...review }, partial };
  const sha256 = await contentSha256(payload);
  const text = JSON.stringify({ ...payload, sha256 });
  requireValid(new TextEncoder().encode(text).length <= MAX_DECISION_BYTES, oversized);
  return {
    text,
    decision: { review: payload.review, choices: cases.map((c) => c.index), createdAt, partial, sha256 },
  };
}

// Check both layers, then use the bundled inputs to recalculate all results.
// There are no exported pass/fail flags, output values or reviewer privileges to trust.
export async function readReportFile(text: string) {
  requireValid(new TextEncoder().encode(text).length <= MAX_DECISION_BYTES, oversized);
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('Choose a valid JSON project bundle or decision file.');
  }
  if (!file || typeof file !== 'object' || !('format' in file) || file.format !== DECISION_FORMAT) {
    return { ...(await sourceFor(text)), decision: undefined };
  }
  requireValid(objectWith(file, ['format', 'createdAt', 'bundle', 'cases', 'review', 'partial', 'sha256']));
  const { sha256, ...payload } = file;
  const { createdAt, review, bundle, cases, partial } = payload;
  requireValid(typeof sha256 === 'string' && typeof bundle === 'string' && typeof partial === 'boolean');
  requireValid(
    typeof createdAt === 'string' &&
      Number.isFinite(Date.parse(createdAt)) &&
      new Date(createdAt).toISOString() === createdAt,
  );
  validateReview(review);
  requireValid(
    sha256 === (await contentSha256(payload)),
    'Decision checksum mismatch. Check the original file.',
  );
  const source = await sourceFor(bundle);
  requireValid(Array.isArray(cases) && cases.length === source.records.length, wrongChoice);
  const choices = source.records.map((record, i) => {
    const entry: unknown = cases[i];
    requireValid(objectWith(entry, ['kind', 'id', 'sha256', 'index']), wrongChoice);
    const expected = selection(record, entry.index);
    requireValid(
      entry.kind === expected.kind && entry.id === expected.id && entry.sha256 === expected.sha256,
      wrongChoice,
    );
    return expected.index;
  });
  const decision: DecisionRecord = { review, createdAt, choices, partial, sha256 };
  return { ...source, decision };
}
