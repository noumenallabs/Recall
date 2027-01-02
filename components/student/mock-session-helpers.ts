import type {ServerMockSection, ServerMockSession} from '../../lib/traps';

export function currentProfileScope(): string {
  if (typeof window === 'undefined') return 'default';
  try {
    return window.localStorage.getItem('recall.profile') || 'default';
  } catch {
    return 'default';
  }
}

export function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function getActiveSection(s: ServerMockSession): ServerMockSection {
  if (s.sections.length > 0) {
    const idx = Math.max(0, Math.min(s.activeSectionIndex ?? 0, s.sections.length - 1));
    return s.sections[idx];
  }
  return {
    index: 0,
    label: 'Section 1',
    startIndex: 0,
    endIndex: s.items.length,
    deadlineAt: s.deadlineAt,
    locked: false,
  };
}

export function computeSectionRemainingMs(s: ServerMockSession): number {
  if (s.pausedAt && typeof s.pausedRemainingMs === 'number' && Number.isFinite(s.pausedRemainingMs)) {
    return Math.max(0, s.pausedRemainingMs);
  }
  const sec = getActiveSection(s);
  const deadline = sec.deadlineAt ?? s.deadlineAt;
  if (!deadline) return 0;
  const delta = Date.parse(deadline) - Date.parse(s.serverNow);
  return Number.isFinite(delta) ? Math.max(0, delta) : 0;
}

export function isUntimedSession(s: ServerMockSession | null, sec?: ServerMockSection | null): boolean {
  if (!s) return false;
  const activeSec = sec ?? getActiveSection(s);
  return !s.deadlineAt && !activeSec.deadlineAt;
}

export function initialIndexForSession(s: ServerMockSession): number {
  const sec = getActiveSection(s);
  if (
    typeof s.lastVisitedIndex === 'number' &&
    s.lastVisitedIndex >= sec.startIndex &&
    s.lastVisitedIndex < sec.endIndex
  ) {
    return s.lastVisitedIndex;
  }
  return sec.startIndex;
}
