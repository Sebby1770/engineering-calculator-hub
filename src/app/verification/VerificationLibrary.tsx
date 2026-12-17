'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import ToolIcon from '@/components/ui/ToolIcon';
import type { VerificationRecord } from './page';

function ReferenceDetails({ record }: { record: VerificationRecord }) {
  const { reference } = record;
  if (!reference)
    return (
      <div className="verification-detail">
        <p>
          Formula ID · <code>{record.slug}</code>
        </p>
        <p className="verification-formula">{record.formula}</p>
        <p>Inputs · {record.expectedInputs}</p>
        <p className="mt-2">No passing reference set for this version. Independent domain review is unassigned.</p>
      </div>
    );
  return (
    <div className="verification-detail">
      <p>
        Formula ID · <code>{record.slug}</code>
      </p>
      <div className="verification-meta">
        <span>Equation v{reference.equationVersion}</span>
        <span>Rules v{reference.ruleVersion}</span>
        <span>
          Cases dated <time dateTime={reference.checkedOn}>{reference.checkedOn}</time>
        </span>
      </div>
      <p className="verification-formula">{record.formula}</p>
      <p>{reference.limits}</p>
      <a className="verification-source" href={reference.sourceUrl} target="_blank" rel="noopener noreferrer">
        {reference.source} <ToolIcon name="diagonal" size={15} />
      </a>
      {reference.additionalSource && (
        <a className="verification-source" href={reference.additionalSource.url} target="_blank" rel="noopener noreferrer">
          {reference.additionalSource.label} <ToolIcon name="diagonal" size={15} />
        </a>
      )}
      {reference.cases.map((example) => (
        <section className="verification-case" key={example.name}>
          <h3>{example.name}</h3>
          <dl className="verification-inputs">
            {example.inputs.map((input) => (
              <div key={input.id}>
                <dt>{input.label}</dt>
                <dd>
                  {input.value} {input.unit}
                </dd>
              </div>
            ))}
          </dl>
          <table>
            <caption className="sr-only">Reference and calculated outputs for {example.name}</caption>
            <thead>
              <tr>
                <th scope="col">Output</th>
                <th scope="col">Expected</th>
                <th scope="col">Calculated</th>
              </tr>
            </thead>
            <tbody>
              {example.outputs.map((output) => (
                <tr key={output.id}>
                  <th scope="row">
                    {output.label} {output.unit && <span>({output.unit})</span>}
                  </th>
                  <td>{example.expected[output.id]}</td>
                  <td>{output.numericValue ?? output.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="verification-case-footer">
            <p>Relative tolerance {example.tolerance}. Zero and text require an exact match.</p>
            <Link href={example.url} prefetch={false}>
              Open with these inputs <ToolIcon name="arrow" size={15} />
            </Link>
          </div>
        </section>
      ))}
    </div>
  );
}

export default function VerificationLibrary({ records }: { records: VerificationRecord[] }) {
  const [query, setQuery] = useState('');
  const [coverage, setCoverage] = useState('all');
  const [expanded, setExpanded] = useState('');

  useEffect(() => {
    function revealAnchor() {
      const slug = window.location.hash.slice(1);
      if (!records.some((record) => record.slug === slug)) return;
      setQuery('');
      setCoverage('all');
      setExpanded(slug);
      requestAnimationFrame(() => document.getElementById(slug)?.scrollIntoView({ block: 'start' }));
    }
    revealAnchor();
    window.addEventListener('hashchange', revealAnchor);
    return () => window.removeEventListener('hashchange', revealAnchor);
  }, [records]);

  function downloadInventory() {
    const inventory = records.map((r) => ({
      formulaId: r.slug,
      name: r.name,
      discipline: r.category,
      formula: r.formula,
      expectedInputs: r.expectedInputs,
      equationVersion: r.equationVersion,
      ruleVersion: r.ruleVersion,
      maintainer: 'Sebby1770/engineering-calculator-hub',
      independentReviewer: null,
      evidence: r.reference ?? null,
      gap: r.reference ? 'Independent review pending' : 'No passing versioned reference set',
    }));
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(inventory, null, 2)], { type: 'application/json' }));
    link.download = 'calculator-evidence.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  const term = query.trim().toLowerCase();
  const matches = records.filter(
    ({ name, category, formula, reference }) =>
      (coverage === 'all' || Boolean(reference) === (coverage === 'checked')) &&
      [name, category, formula, reference?.source].some((field) => field?.toLowerCase().includes(term)),
  );

  function toggleRecord(slug: string) {
    const next = expanded === slug ? '' : slug;
    setExpanded(next);
    const url = new URL(window.location.href);
    url.hash = next;
    window.history.replaceState(null, '', url);
  }

  return (
    <section aria-label="Calculator verification records">
      <button type="button" onClick={downloadInventory} className="mt-2 text-sm underline">
        Download the complete evidence inventory (JSON)
      </button>
      <div className="verification-controls">
        <label className="verification-search">
          <ToolIcon name="search" size={17} />
          <input
            type="search"
            aria-label="Search verification records"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by tool, discipline or source"
          />
        </label>
        <select
          value={coverage}
          aria-label="Filter by coverage"
          onChange={(event) => setCoverage(event.target.value)}
        >
          <option value="all">All calculators</option>
          <option value="checked">Checks passed</option>
          <option value="unavailable">No verified cases</option>
        </select>
        <span role="status">
          {matches.length} {matches.length === 1 ? 'record' : 'records'}
        </span>
      </div>
      {matches.length === 0 && (
        <div className="verification-empty">
          <p>No calculators match these filters.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCoverage('all');
            }}
          >
            Clear filters
          </button>
        </div>
      )}
      {matches.map((record) => {
        const { name, slug, category, reference } = record;
        const isOpen = expanded === slug;
        return (
          <article key={slug} id={slug} className="verification-record">
            <div className="verification-row">
              <h2>
                <button type="button" onClick={() => toggleRecord(slug)} aria-expanded={isOpen}>
                  <ToolIcon name="arrow" size={16} />
                  {name}
                </button>
              </h2>
              <span className="verification-category">{category}</span>
              {reference ? (
                <span className="verification-pass">
                  {reference.cases.length} {reference.cases.length === 1 ? 'case' : 'cases'} passed
                </span>
              ) : (
                <span>No verified cases</span>
              )}
              <Link href={`/${slug}`} aria-label={`Open ${name} calculator`} prefetch={false}>
                Open <ToolIcon name="arrow" size={15} />
              </Link>
            </div>
            {isOpen && <ReferenceDetails record={record} />}
          </article>
        );
      })}
    </section>
  );
}
