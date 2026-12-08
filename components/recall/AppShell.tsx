'use client';

import React from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertCircle,
  BarChart3,
  BookOpen,
  CalendarCheck2,
  ClipboardCheck,
  FlaskConical,
  Plus,
  Settings,
  Shield,
  SlidersHorizontal,
} from 'lucide-react';
import { useRecall } from './RecallProvider';

export type NavKey =
  | 'today'
  | 'practice'
  | 'mistakes'
  | 'progress'
  | 'pilot'
  | 'settings'
  | 'review'
  | 'lead'
  | 'admin';

export function AppShell({
  children,
  rightPanel,
  activeNav = 'today',
  wide = false,
}: {
  children: React.ReactNode;
  rightPanel?: React.ReactNode;
  activeNav?: NavKey;
  wide?: boolean;
}) {
  const { data, openLogMiss } = useRecall();

  const dateLabel =
    data?.todayPlan.dateLabel ??
    new Date().toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });

  const initials = (data?.profile.name ?? 'AR')
    .split(/\s+/)
    .filter((w) => !w.endsWith('.'))
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="rc-shell">
      <a href="#main-content" className="rc-skip">
        Skip to content
      </a>

      {/* Desktop Left Sidebar */}
      <aside className="rc-sidebar" aria-label="Primary navigation">
        <Link href="/today" className="rc-brand">
          <span className="rc-brand-mark" aria-hidden="true">
            R
          </span>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.98rem', lineHeight: 1.1 }}>
              Recall
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>
              NEET PG · INI-CET
            </div>
          </div>
        </Link>

        <button
          type="button"
          className="rc-btn rc-btn-primary"
          onClick={() => openLogMiss()}
          style={{ width: '100%', justifyContent: 'space-between', marginBottom: 10 }}
        >
          <span className="rc-row" style={{ gap: 7 }}>
            <Plus size={17} strokeWidth={2.2} />
            Log a miss
          </span>
          <span
            className="rc-mono"
            style={{
              fontSize: '0.72rem',
              padding: '2px 6px',
              borderRadius: 4,
              background: 'rgba(255,255,255,0.18)',
            }}
          >
            L
          </span>
        </button>

        <nav className="rc-stack" style={{ gap: 2 }}>
          <div className="rc-nav-section-label">Study</div>
          <Link href="/today" className="rc-nav-link" data-active={activeNav === 'today'}>
            <CalendarCheck2 size={17} strokeWidth={1.75} />
            <span>Today</span>
            {data && data.todayPlan.items.length > 0 && (
              <span
                className="rc-mono"
                style={{
                  marginLeft: 'auto',
                  fontSize: '0.74rem',
                  color: 'var(--text-3)',
                }}
              >
                {data.todayPlan.items.length}
              </span>
            )}
          </Link>
          <Link href="/practice" className="rc-nav-link" data-active={activeNav === 'practice'}>
            <BookOpen size={17} strokeWidth={1.75} />
            <span>Practice</span>
          </Link>
          <Link href="/mistakes" className="rc-nav-link" data-active={activeNav === 'mistakes'}>
            <AlertCircle size={17} strokeWidth={1.75} />
            <span>Mistakes</span>
            {data && data.mistakes.length > 0 && (
              <span
                className="rc-mono"
                style={{
                  marginLeft: 'auto',
                  fontSize: '0.74rem',
                  color: 'var(--text-3)',
                }}
              >
                {data.mistakes.filter((m) => m.status !== 'stable').length}
              </span>
            )}
          </Link>
          <Link href="/progress" className="rc-nav-link" data-active={activeNav === 'progress'}>
            <BarChart3 size={17} strokeWidth={1.75} />
            <span>Progress</span>
          </Link>
          <Link href="/pilot" className="rc-nav-link" data-active={activeNav === 'pilot'}>
            <FlaskConical size={17} strokeWidth={1.75} />
            <span>CV Pilot</span>
          </Link>
          <Link href="/settings" className="rc-nav-link" data-active={activeNav === 'settings'}>
            <Settings size={17} strokeWidth={1.75} />
            <span>Settings</span>
          </Link>

          <div className="rc-nav-section-label" style={{ marginTop: 8 }}>
            Clinical Ops
          </div>
          <Link href="/review" className="rc-nav-link" data-active={activeNav === 'review'}>
            <ClipboardCheck size={17} strokeWidth={1.75} />
            <span>Reviewer Desk</span>
          </Link>
          <Link href="/lead" className="rc-nav-link" data-active={activeNav === 'lead'}>
            <Shield size={17} strokeWidth={1.75} />
            <span>Lead Console</span>
          </Link>
          <Link
            href="/admin/dashboard"
            className="rc-nav-link"
            data-active={activeNav === 'admin'}
          >
            <Activity size={17} strokeWidth={1.75} />
            <span>Founder Signals</span>
          </Link>
        </nav>

        <div
          style={{
            marginTop: 'auto',
            paddingTop: 14,
            borderTop: '1px solid var(--border)',
            fontSize: '0.8rem',
            color: 'var(--text-3)',
          }}
        >
          <div style={{ fontWeight: 600, color: 'var(--text-2)' }}>
            {data?.profile.name ?? 'Dr. Ananya Rao'}
          </div>
          <div>
            {data?.profile.examTarget ?? 'Both'} · {data?.profile.dailyMinutes ?? 20} min/day
          </div>
        </div>
      </aside>

      {/* Mobile Sticky Header */}
      <header className="rc-mobile-header">
        <div className="rc-row" style={{ gap: 8 }}>
          <Link href="/today" className="rc-brand-mark" aria-label="Recall home">
            R
          </Link>
          <span style={{ fontWeight: 600, fontSize: '0.92rem' }}>{dateLabel}</span>
        </div>
        <div className="rc-row" style={{ gap: 8 }}>
          <Link href="/pilot" className="rc-chip rc-chip-accent">
            PILOT
          </Link>
          <Link
            href="/settings"
            className="rc-btn rc-btn-sm"
            style={{ width: 36, padding: 0, borderRadius: '999px' }}
            aria-label="Settings and profile"
          >
            <span className="rc-mono" style={{ fontSize: '0.76rem' }}>
              {initials || <SlidersHorizontal size={15} />}
            </span>
          </Link>
        </div>
      </header>

      {/* Main Center + Optional Right Contextual Panel */}
      <div className="rc-main-wrap">
        <main id="main-content" className="rc-center" data-wide={wide ? 'true' : undefined}>
          {children}
        </main>
        {rightPanel && (
          <aside className="rc-right-panel" aria-label="Context panel">
            {rightPanel}
          </aside>
        )}
      </div>

      {/* Mobile Bottom 5-Slot Navigation (Thumb-first, v3 UX §3) */}
      <nav className="rc-mobile-nav" aria-label="Mobile navigation">
        <Link
          href="/today"
          className="rc-mobile-nav-item"
          data-active={activeNav === 'today'}
        >
          <CalendarCheck2 size={20} strokeWidth={1.75} />
          <span>Today</span>
        </Link>
        <Link
          href="/practice"
          className="rc-mobile-nav-item"
          data-active={activeNav === 'practice'}
        >
          <BookOpen size={20} strokeWidth={1.75} />
          <span>Practice</span>
        </Link>
        <button
          type="button"
          className="rc-mobile-capture-btn"
          onClick={() => openLogMiss()}
          aria-label="Log a miss"
        >
          <Plus size={22} strokeWidth={2.4} />
        </button>
        <Link
          href="/mistakes"
          className="rc-mobile-nav-item"
          data-active={activeNav === 'mistakes'}
        >
          <AlertCircle size={20} strokeWidth={1.75} />
          <span>Mistakes</span>
        </Link>
        <Link
          href="/progress"
          className="rc-mobile-nav-item"
          data-active={activeNav === 'progress'}
        >
          <BarChart3 size={20} strokeWidth={1.75} />
          <span>Progress</span>
        </Link>
      </nav>
    </div>
  );
}
