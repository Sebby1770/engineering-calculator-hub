import Link from 'next/link';
import { categories } from '@/data/categories';
import type { CalculatorMeta } from '@/types';
import CategoryIcon from './CategoryIcon';
import ToolIcon from './ToolIcon';

interface CalculatorCardProps {
  meta: CalculatorMeta;
  formula?: string;
  favorite?: boolean;
  onToggleFavorite?: (slug: string) => void;
}

export default function CalculatorCard({ meta, formula, favorite, onToggleFavorite }: CalculatorCardProps) {
  const category = categories.find(c => c.id === meta.category);
  return (
    <article className="library-card" data-category={meta.category}>
      <div className="card-top">
        <span className="card-category-icon"><CategoryIcon category={meta.category} className="h-5 w-5" /></span>
        <span className="card-category">{category?.name.replace(' Engineering', '')}</span>
        {onToggleFavorite && <button type="button" className="card-star" aria-pressed={Boolean(favorite)}
          aria-label={`${favorite ? 'Remove' : 'Add'} ${meta.shortTitle} ${favorite ? 'from' : 'to'} favourites`}
          onClick={() => onToggleFavorite(meta.slug)}><ToolIcon name="star" size={16} /></button>}
      </div>
      <h3><Link href={`/${meta.slug}`} className="card-link">{meta.shortTitle}</Link></h3>
      <p className="card-description">{meta.description}</p>
      {formula && <div className="card-formula"><code title={formula}>{formula}</code><ToolIcon name="arrow" size={16} /></div>}
    </article>
  );
}
