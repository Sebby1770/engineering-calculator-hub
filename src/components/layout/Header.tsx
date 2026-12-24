'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { openCalculatorSearch } from '@/lib/calculatorActivity';
import ToolIcon from '@/components/ui/ToolIcon';
import { planners, PlannerLinks } from '@/components/navigation/Planners';
import Brand from './Brand';
import { useTheme } from './ThemeProvider';

const links = [
  { href: '/#calculators', title: 'Library', path: '/' },
  { href: '/workbench', title: 'Workbench', path: '/workbench' },
  { href: '/lab', title: 'Design lab', path: '/lab' },
  { href: '/verification', title: 'Verification', path: '/verification' },
  { href: '/workspace', title: 'Workspace', path: '/workspace' },
  { href: '/pricing', title: 'Pricing', path: '/pricing' },
];

function PlannerMenu({ current }: { current: string }) {
  const [open, setOpen] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (!holder.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);
  return (
    <div
      className="planner-menu"
      ref={holder}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
    >
      <button
        type="button"
        ref={toggle}
        aria-expanded={open}
        aria-controls="planner-options"
        data-active={planners.some((item) => item.href === current)}
        onClick={() => setOpen(!open)}
      >
        Planners{' '}
        <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true">
          <path d="m3 5 4 4 4-4" stroke="currentColor" fill="none" strokeWidth="1.6" />
        </svg>
      </button>
      <div id="planner-options" hidden={!open}>
        <PlannerLinks current={current} close={() => setOpen(false)} />
      </div>
    </div>
  );
}

export default function Header() {
  const pathname = usePathname();
  const { theme, toggle } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        menuButton.current?.focus();
      }
    }
    function onOutside(event: PointerEvent) {
      if (!headerRef.current?.contains(event.target as Node)) setMobileOpen(false);
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
    };
  }, [mobileOpen]);

  const navLinks = links.map(({ href, title, path }) => (
    <Link
      key={href}
      href={href}
      aria-current={pathname === path ? 'page' : undefined}
      onClick={() => setMobileOpen(false)}
    >
      {title}
    </Link>
  ));

  return (
    <header className="hub-header" ref={headerRef}>
      <div className="hub-wrap hub-header-inner">
        <Brand />
        <nav aria-label="Main navigation" className="hub-nav">
          {navLinks.slice(0, 2)}
          <PlannerMenu current={pathname} />
          {navLinks.slice(2)}
        </nav>
        <div className="hub-actions">
          <button
            type="button"
            className="hub-search-action"
            aria-label="Find a calculator"
            aria-keyshortcuts="Meta+K Control+K"
            onClick={() => {
              setMobileOpen(false);
              openCalculatorSearch();
            }}
          >
            <ToolIcon name="search" size={15} />
            <span>Find a tool</span>
            <kbd>⌘/Ctrl K</kbd>
          </button>
          <button
            type="button"
            className="hub-icon-button"
            onClick={toggle}
            aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
          >
            <ToolIcon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
          <Link href="/account" className="hub-icon-button hub-account" aria-label="Account" title="Account">
            <ToolIcon name="user" size={17} />
          </Link>
          <button
            ref={menuButton}
            type="button"
            className="hub-icon-button hub-menu-button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            <ToolIcon name={mobileOpen ? 'close' : 'menu'} />
          </button>
        </div>
      </div>
      {mobileOpen && (
        <nav aria-label="Mobile navigation" id="mobile-navigation" className="hub-mobile-nav">
          {navLinks.slice(0, 2)}
          {planners.map(({ href, title }) => (
            <Link key={href} href={href} onClick={() => setMobileOpen(false)}>
              {title}
            </Link>
          ))}
          {navLinks.slice(2)}
          <Link href="/account" onClick={() => setMobileOpen(false)}>
            Account
          </Link>
          <Link href="/feedback" onClick={() => setMobileOpen(false)}>
            Feedback
          </Link>
        </nav>
      )}
    </header>
  );
}
