'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { calculators, getEngineeringToolBySlug } from '@/data/calculators';
import { categories } from '@/data/categories';
import { rankCalculators } from '@/lib/calculatorSearch';
import { CALCULATOR_ACTIVITY_EVENT, FAVORITES_STORAGE_KEY, RECENT_CALCULATORS_STORAGE_KEY, getCalculatorActivity, toggleFavoriteCalculator, type CalculatorActivity } from '@/lib/calculatorActivity';
import CalculatorCard from '@/components/ui/CalculatorCard';
import CategoryIcon from '@/components/ui/CategoryIcon';
import ToolIcon from '@/components/ui/ToolIcon';
import type { Category } from '@/types';
import './libraryStudies.css';

const featuredSlugs = [
  'simply-supported-beam-calculator', 'ohms-law-calculator', 'engineering-unit-converter',
  'reynolds-number-calculator', 'derivative-calculator', 'gear-train-calculator',
  'manning-flow-calculator', 'triangle-calculator', 'matrix-determinant-calculator',
];
const bySlug = new Map(calculators.map(tool => [tool.meta.slug, tool]));
function toolsForSlugs(slugs: string[]) {
  return slugs.flatMap(slug => bySlug.get(slug) ?? []);
}
const catalog = [...toolsForSlugs(featuredSlugs), ...calculators.filter(tool => !featuredSlugs.includes(tool.meta.slug))];
const studySlugs = new Set(catalog.filter(tool => getEngineeringToolBySlug(tool.meta.slug)).map(tool => tool.meta.slug));
const disciplines = categories.filter(category => catalog.some(tool => tool.meta.category === category.id));

const collections = [
  { id: 'all', title: 'All tools', icon: 'grid' },
  { id: 'favorites', title: 'Favourites', icon: 'star' },
  { id: 'recent', title: 'Recent', icon: 'clock' },
] as const;
type Collection = typeof collections[number]['id'];
type Filters = { category: Category | 'all'; q: string; view: Collection; studies: boolean };
const defaults: Filters = { category: 'all', q: '', view: 'all', studies: false };
const pageSize = 9;

function locationFilters(params: URLSearchParams): Filters {
  return {
    category: disciplines.find(d => d.id === params.get('category'))?.id ?? 'all',
    q: params.get('q') ?? '',
    studies: params.get('studies') === '1',
    view: collections.find(c => c.id === params.get('view'))?.id ?? 'all',
  };
}

// Keep the catalogue itself in the static HTML while listening for App Router navigation.
function LibraryNavigation({ onNavigate }: { onNavigate: () => void }) {
  const params = useSearchParams();
  useEffect(() => { onNavigate(); }, [params, onNavigate]);
  return null;
}

export default function CalculatorLibrary() {
  const [filters, setFilters] = useState(defaults);
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [activity, setActivity] = useState<CalculatorActivity>({ favorites: [], recent: [] });
  const searchRef = useRef<HTMLInputElement>(null);
  const sectionRef = useRef<HTMLElement>(null);

  const readLocation = useCallback(() => {
    const params = new URLSearchParams(window.location.search);
    setFilters(locationFilters(params));
    const show = Number(params.get('show'));
    setVisibleCount(Number.isInteger(show) ? Math.min(catalog.length, Math.max(pageSize, show)) : pageSize);
  }, []);

  useEffect(() => {
    const refreshActivity = () => setActivity(getCalculatorActivity());
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === FAVORITES_STORAGE_KEY || event.key === RECENT_CALCULATORS_STORAGE_KEY) refreshActivity();
    };
    const shortcut = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.altKey || event.metaKey ||
        (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select, [role="dialog"]')))) return;
      event.preventDefault();
      searchRef.current?.focus();
    };

    refreshActivity();
    const { category, q, view, studies } = locationFilters(new URLSearchParams(window.location.search));
    if (!window.location.hash && (category !== 'all' || q || view !== 'all' || studies)) sectionRef.current?.scrollIntoView({ behavior: 'instant' });
    window.addEventListener('keydown', shortcut);
    window.addEventListener('storage', onStorage);
    window.addEventListener(CALCULATOR_ACTIVITY_EVENT, refreshActivity);
    return () => {
      window.removeEventListener('keydown', shortcut);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(CALCULATOR_ACTIVITY_EVENT, refreshActivity);
    };
  }, []);

  function updateFilters(update: Partial<Filters>) {
    const next = { ...filters, ...update };
    setFilters(next);
    setVisibleCount(pageSize);
    const url = new URL(window.location.href);
    url.searchParams.delete('show');
    if (next.studies) url.searchParams.set('studies', '1');
    else url.searchParams.delete('studies');
    for (const key of ['category', 'q', 'view'] as const) {
      if (next[key] === defaults[key]) url.searchParams.delete(key);
      else url.searchParams.set(key, next[key]);
    }
    window.history.replaceState(null, '', url);
  }

  function showMore() {
    const count = Math.min(visibleCount + pageSize, filtered.length);
    setVisibleCount(count);
    const url = new URL(window.location.href);
    url.searchParams.set('show', String(count));
    window.history.replaceState(null, '', url);
  }

  const matches = useMemo(() => {
    const collection = filters.view === 'all' ? catalog : toolsForSlugs(activity[filters.view]);
    const available = filters.studies ? collection.filter(tool => studySlugs.has(tool.meta.slug)) : collection;
    return filters.q.trim() ? rankCalculators(available, filters.q) : available;
  }, [filters.view, filters.q, filters.studies, activity]);
  const counts = new Map<Category, number>();
  for (const tool of matches) {
    const { category } = tool.meta;
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  const filtered = filters.category === 'all' ? matches : matches.filter(tool => tool.meta.category === filters.category);
  const isFiltered = filters.category !== 'all' || Boolean(filters.q) || filters.studies;
  const emptyTitle = filters.studies ? 'No matching studies' : isFiltered ? 'No matching calculators' : filters.view === 'favorites' ? 'No favourites yet' : 'No recent calculators yet';
  const emptyHint = filters.studies ? 'Change your search or turn off Range studies to see other tools.' : isFiltered ? 'Try another discipline or a shorter search.' : filters.view === 'favorites' ? 'Select the star on any calculator to keep it here.' : 'Calculators you open will appear here on this device.';
  const setCategory = (category: Filters['category']) => updateFilters({ category });

  return (
    <section id="calculators" ref={sectionRef} className="hub-wrap library" aria-labelledby="library-title">
      <Suspense fallback={null}><LibraryNavigation onNavigate={readLocation} /></Suspense>
      <div className="library-heading">
        <h2 id="library-title">Calculator library</h2>
        <div className="collection-tabs" role="group" aria-label="Calculator collection">
          {collections.map(item => (
            <button type="button" key={item.id} aria-pressed={filters.view === item.id} onClick={() => updateFilters({ ...defaults, view: item.id, studies: filters.studies })}>
              <ToolIcon name={item.icon} size={15} />{item.title}
            </button>
          ))}
        </div>
      </div>
      <div className="library-body">
        <aside className="discipline-panel" aria-label="Disciplines">
          <h3 className="library-label">Disciplines</h3>
          <button className="discipline-choice" type="button" aria-pressed={filters.category === 'all'} onClick={() => setCategory('all')}>
            <ToolIcon name="grid" size={16} /> All disciplines <span>{matches.length}</span>
          </button>
          {disciplines.map(d => (
            <button className="discipline-choice" key={d.id} type="button" aria-pressed={filters.category === d.id} onClick={() => setCategory(d.id)}>
              <CategoryIcon category={d.id} />{d.name.replace(' Engineering', '')}<span>{counts.get(d.id) ?? 0}</span>
            </button>
          ))}
        </aside>
        <div className="library-main">
          <div className="library-search-row">
            <div className="library-search">
              <ToolIcon name="search" size={18} />
              <input type="text" ref={searchRef} value={filters.q} onChange={e => updateFilters({ q: e.target.value })} aria-label="Search calculator library" placeholder="Search by name, formula or unit…" />
              {filters.q ? <button type="button" aria-label="Clear search" onClick={() => { updateFilters({ q: '' }); searchRef.current?.focus(); }}><ToolIcon name="close" size={16} /></button> : <kbd>/</kbd>}
            </div>
            <button
              type="button"
              className="library-study-toggle"
              aria-pressed={filters.studies}
              onClick={() => updateFilters({ studies: !filters.studies })}
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M2 2v16h16M5 13l4-4 3 2 6-8" />
              </svg>
              Range studies
            </button>
            <span className="library-total" role="status">
              {filtered.length} {filters.studies
                ? (filtered.length === 1 ? 'study' : 'studies')
                : (filtered.length === 1 ? 'tool' : 'tools')}
            </span>
          </div>
          <select className="mobile-disciplines" value={filters.category} onChange={e => setCategory(e.target.value as Filters['category'])} aria-label="Filter by discipline">
            <option value="all">All disciplines ({matches.length})</option>
            {disciplines.map(d => <option key={d.id} value={d.id}>{d.name} ({counts.get(d.id) ?? 0})</option>)}
          </select>
          {filtered.length > 0 ? (
            <>
              <div className="library-cards">
                {filtered.slice(0, visibleCount).map(({ meta, formula }) => {
                  const card = (
                    <CalculatorCard key={meta.slug} meta={meta} formula={formula}
                      favorite={activity.favorites.includes(meta.slug)} onToggleFavorite={toggleFavoriteCalculator} />
                  );
                  if (!studySlugs.has(meta.slug)) return card;
                  return (
                    <div className="library-study-tool" key={meta.slug}>
                      {card}
                      <Link className="library-study-link" href={{ pathname: `/${meta.slug}`, query: { study: '1' } }}
                        prefetch={false} aria-label={`Study range for ${meta.shortTitle}`}>
                        Study range <ToolIcon name="diagonal" size={14} />
                      </Link>
                    </div>
                  );
                })}
              </div>
              {visibleCount < filtered.length && <button className="library-more" type="button" onClick={showMore}>
                Show {Math.min(pageSize, filtered.length - visibleCount)} more {filters.studies ? 'studies' : 'calculators'} <ToolIcon name="down" size={15} />
              </button>}
            </>
          ) : <div className="library-empty">
            <ToolIcon name={isFiltered ? 'search' : filters.view === 'favorites' ? 'star' : 'clock'} size={24} />
            <h3>{emptyTitle}</h3><p>{emptyHint}</p>
            <button type="button" onClick={() => updateFilters(isFiltered ? { ...defaults, view: filters.view } : defaults)}>{isFiltered ? 'Clear filters' : 'Browse all tools'}</button>
          </div>}
        </div>
      </div>
    </section>
  );
}
