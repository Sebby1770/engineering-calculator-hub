import Link from 'next/link';
import { activeFormulaFields } from '@/lib/formulaInputs';
import { absoluteUrl } from '@/lib/site';
import type { Metadata } from 'next';
import { calculators, getEngineeringToolBySlug } from '@/data/calculators';
import { specialistInputs } from '@/data/specialistInputs';
import { categories } from '@/data/categories';
import { getFormulaVerification } from '@/data/formulaVerification';
import VerificationLibrary from './VerificationLibrary';
import ReplayPanel from './ReplayPanel';
import './verification.css';
import './replay.css';

export const metadata: Metadata = {
  title: 'Formula verification',
  alternates: { canonical: absoluteUrl('/verification') },
  description:
    'Inspect numerical reference cases, formula versions, source material and model limits for each calculator.',
};

function verificationRecords() {
  return calculators
    .map(({ meta, formula }) => {
      const reference = getFormulaVerification(meta.slug);
      const definition = getEngineeringToolBySlug(meta.slug);
      const fields = definition?.fields ?? [];
      const expectedInputs = fields.length
        ? fields.map((f) => f.label + (f.unit ? ' (' + f.unit + ')' : '')).join(', ')
        : specialistInputs[meta.slug];
      if (!expectedInputs) throw new Error('Missing calculator input inventory for ' + meta.slug);
      return {
        slug: meta.slug,
        expectedInputs,
        equationVersion: definition?.equationVersion ?? null,
        ruleVersion: definition?.ruleVersion ?? null,
        name: meta.shortTitle,
        category: categories.find((item) => item.id === meta.category)?.name ?? meta.category,
        formula,
        reference: reference && {
          ...reference,
          cases: reference.cases.map(({ inputs, ...example }) => {
            const active = activeFormulaFields(fields, inputs);
            return {
              ...example,
              url: `/${meta.slug}?${new URLSearchParams(active.map(({ id }) => [id, String(inputs[id])]))}`,
              inputs: active.map(({ id, label, options, unit }) => ({
                id,
                label,
                unit,
                value: options?.find((option) => option.value === inputs[id])?.label ?? String(inputs[id]),
              })),
            };
          }),
        },
      };
    })
    .sort(
      (a, b) => Number(Boolean(b.reference)) - Number(Boolean(a.reference)) || a.name.localeCompare(b.name, 'en'),
    );
}

export type VerificationRecord = ReturnType<typeof verificationRecords>[number];

export default function VerificationPage() {
  const records = verificationRecords();
  const covered = records.filter((record) => record.reference);
  const cases = covered.reduce((total, record) => total + (record.reference?.cases.length ?? 0), 0);
  return (
    <div className="verification-page">
      <div className="hub-wrap">
        <h1>Formula verification</h1>
        <p className="verification-intro">
          {covered.length} of {records.length} calculators passed {cases} automated reference cases. Each check
          compares unrounded results with fixed expectations for the listed equation and rule versions.
        </p>
        <ReplayPanel titles={Object.fromEntries(records.map(({ slug, name }) => [slug, name]))} />
        <p className="mt-3 text-sm">
          <Link className="underline" href="/benchmark">
            Run the 20-step performance test ↗
          </Link>
        </p>
        <VerificationLibrary records={records} />
      </div>
    </div>
  );
}
