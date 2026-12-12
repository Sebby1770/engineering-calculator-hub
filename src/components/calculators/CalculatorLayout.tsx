'use client';

import { Fragment, useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import type { CalculatorConfig } from '@/types';
import { getRelatedCalculators } from '@/data/calculators';
import { categories } from '@/data/categories';
import { getFormulaVerification } from '@/data/formulaVerification';
import CopyButton from '@/components/ui/CopyButton';
import ShareButton from '@/components/ui/ShareButton';
import FavoriteButton from '@/components/ui/FavoriteButton';
import CalculatorCard from '@/components/ui/CalculatorCard';
import CategoryIcon from '@/components/ui/CategoryIcon';
import SaveToWorkspaceButton from '@/components/workspace/SaveToWorkspaceButton';
import { AdBanner, AdSidebar, AdInContent, AdBetweenCards } from '@/components/ads';
import type { CalculatorCapture } from '@/lib/workspace';
import { recordRecentCalculator } from '@/lib/calculatorActivity';

interface CalculatorLayoutProps {
  config: CalculatorConfig;
  result?: string;
  evidence?: CalculatorCapture;
  children: ReactNode;
}

export default function CalculatorLayout({ config, result, evidence, children }: CalculatorLayoutProps) {
  const { meta, formula, formulaExplanation, exampleUsage, faqs, relatedSlugs, quality } = config;
  const verification = getFormulaVerification(meta.slug);
  const related = getRelatedCalculators(relatedSlugs);
  const category = categories.find((item) => item.id === meta.category);
  const title = meta.title.split(/ [–-] /, 1)[0];

  useEffect(() => {
    recordRecentCalculator(meta.slug);
  }, [meta.slug]);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <nav aria-label="Breadcrumb" className="no-print mb-6">
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-surface-600 dark:text-surface-400">
          <li><Link href="/" className="hover:underline">Library</Link></li>
          {category && (
            <li>
              <span aria-hidden="true" className="mr-2">/</span>
              <Link href={`/?category=${meta.category}`} className="hover:underline">{category.name}</Link>
            </li>
          )}
          <li aria-current="page">
            <span aria-hidden="true" className="mr-2">/</span>
            {meta.shortTitle}
          </li>
        </ol>
      </nav>

      <AdBanner className="no-print mb-6" />

      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="max-w-3xl">
          <h1 className="text-balance font-display text-3xl font-bold leading-tight tracking-tight text-surface-900 sm:text-4xl lg:text-5xl dark:text-white">
            {title}
          </h1>
          <p className="mt-3 text-pretty leading-relaxed text-surface-600 sm:text-lg dark:text-surface-300">
            {meta.description}
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <FavoriteButton slug={meta.slug} />
          <ShareButton title={meta.title} />
        </div>
      </div>

      <nav aria-label="Calculator sections" className="no-print my-6 flex flex-wrap gap-x-5 border-y border-surface-300 text-sm font-semibold text-brand-800 sm:gap-x-7 dark:border-surface-700 dark:text-brand-300">
        <a className="py-2.5 hover:underline" href="#calculator">Calculator</a>
        <a className="py-2.5 hover:underline" href="#reference">Formula &amp; example</a>
        {faqs.length > 0 && <a className="py-2.5 hover:underline" href="#questions">FAQ</a>}
        {related.length > 0 && <a className="py-2.5 hover:underline" href="#related">Related tools</a>}
      </nav>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(300px,0.48fr)] lg:gap-8">
        <div className="min-w-0">
          <section id="calculator" tabIndex={-1} aria-labelledby="calculator-heading" className="scroll-mt-24 rounded-xl border border-surface-300 bg-white shadow-sm dark:border-surface-700 dark:bg-surface-900">
            <div className="flex items-center gap-3 border-b border-surface-200 px-4 py-4 sm:px-6 dark:border-surface-700">
              <CategoryIcon category={meta.category} className="h-5 w-5 text-brand-700 dark:text-brand-300" />
              <h2 id="calculator-heading" className="font-display text-lg font-semibold text-surface-900 dark:text-white">Calculator</h2>
            </div>
            <div className="min-w-0 p-4 sm:p-6">{children}</div>
            {result && (
              <div className="no-print space-y-3 rounded-b-xl border-t border-surface-200 bg-surface-50 p-4 sm:p-6 dark:border-surface-700 dark:bg-surface-800/50">
                <CopyButton text={result} />
                <SaveToWorkspaceButton
                  calculatorSlug={meta.slug}
                  calculatorTitle={meta.shortTitle}
                  formula={formula}
                  result={result}
                  evidence={evidence}
                />
              </div>
            )}
          </section>
          <p className="mt-4 text-sm leading-relaxed text-surface-600 dark:text-surface-400" role="note">
            <strong className="text-surface-800 dark:text-surface-200">Engineering verification required.</strong>{' '}
            This reference tool is not a certified design, safety, or compliance calculation. Check units,
            assumptions, tolerances, datasheets, and applicable standards before relying on a result.{' '}
            <Link href="/terms" className="underline underline-offset-2">Read the terms.</Link>
          </p>
          <AdInContent className="no-print" />
        </div>

        <div className="min-w-0">
          <section id="reference" tabIndex={-1} aria-labelledby="reference-heading" className="scroll-mt-24 space-y-5 rounded-xl border border-surface-300 bg-white/80 p-4 sm:p-6 dark:border-surface-700 dark:bg-surface-900/70">
            <div>
              <h2 id="reference-heading" className="font-display text-xl font-semibold text-surface-900 dark:text-white">Formula</h2>
              <div className="mt-3 rounded-md border-l-2 border-brand-600 bg-brand-50 px-4 py-3 dark:border-brand-400 dark:bg-brand-950/60">
                <code className="font-mono text-sm font-semibold leading-relaxed text-brand-900 [overflow-wrap:anywhere] dark:text-brand-200">{formula}</code>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-surface-700 dark:text-surface-300">{formulaExplanation}</p>
            </div>
            <div className="border-t border-surface-200 pt-4 dark:border-surface-700">
              <h3 className="font-display text-base font-semibold text-surface-900 dark:text-white">Worked example</h3>
              <p className="mt-2 text-sm leading-relaxed text-surface-700 dark:text-surface-300">{exampleUsage}</p>
            </div>
            {verification && (
              <Link href={`/verification#${meta.slug}`} className="block border-t border-surface-200 pt-4 text-sm font-semibold text-brand-700 underline underline-offset-4 dark:border-surface-700 dark:text-brand-300">
                View reference cases · equation {verification.equationVersion} · rules {verification.ruleVersion}
              </Link>
            )}
            {quality && !verification && (
              <div className="border-t border-surface-200 pt-4 dark:border-surface-700">
                <h3 className="text-sm font-semibold text-surface-900 dark:text-white">{quality.label}</h3>
                <p className="mt-1 text-sm leading-relaxed text-surface-600 dark:text-surface-400">{quality.summary}</p>
                <p className="mt-2 text-xs text-surface-600 dark:text-surface-400">Tests updated {quality.lastReviewed}</p>
              </div>
            )}
          </section>
          <AdSidebar className="no-print mt-6 hidden xl:block" />
        </div>
      </div>

      {faqs.length > 0 && (
        <section id="questions" tabIndex={-1} aria-labelledby="questions-heading" className="mt-10 scroll-mt-24">
          <h2 id="questions-heading" className="mb-3 font-display text-2xl font-bold text-surface-900 dark:text-white">Frequently asked questions</h2>
          <div className="divide-y divide-surface-200 rounded-lg border border-surface-300 bg-white dark:divide-surface-700 dark:border-surface-700 dark:bg-surface-900">
            {faqs.map((faq) => (
              <details key={faq.question} className="group">
                <summary className="flex cursor-pointer items-center justify-between gap-4 px-4 py-4 font-medium text-surface-900 hover:text-brand-700 sm:px-6 dark:text-white dark:hover:text-brand-300">
                  {faq.question}
                  <svg aria-hidden="true" className="h-4 w-4 shrink-0 text-surface-500 group-open:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>
                </summary>
                <p className="max-w-4xl px-4 pb-4 leading-relaxed text-surface-700 sm:px-6 dark:text-surface-300">{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      {related.length > 0 && (
        <section id="related" tabIndex={-1} aria-labelledby="related-heading" className="mt-10 scroll-mt-24">
          <h2 id="related-heading" className="mb-4 font-display text-2xl font-bold text-surface-900 dark:text-white">Related calculators</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {related.map((tool, index) => (
              <Fragment key={tool.meta.slug}>
                {index === 2 && <AdBetweenCards className="no-print sm:col-span-2" />}
                <CalculatorCard meta={tool.meta} />
              </Fragment>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
