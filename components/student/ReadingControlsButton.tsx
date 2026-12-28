'use client';

import {useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore} from 'react';
import {SegmentedTabs} from '../ui/SegmentedTabs';
import {
  readShowTimerPref,
  readTextSizePref,
  readThemePref,
  subscribeReadingPrefs,
  writeShowTimerPref,
  writeTextSizePref,
  writeThemePref,
  type ShowTimerPref,
  type TextSizePref,
  type ThemePref,
} from '../../lib/reading-prefs';
import {realActions} from './actions';

const THEME_ITEMS: ReadonlyArray<{id: ThemePref; label: string}> = [
  {id: 'system', label: 'System'},
  {id: 'light', label: 'Light'},
  {id: 'dark', label: 'Dark'},
];

const TEXT_SIZE_ITEMS: ReadonlyArray<{id: TextSizePref; label: string}> = [
  {id: 's', label: 'S'},
  {id: 'm', label: 'M'},
  {id: 'l', label: 'L'},
];

const TIMER_ITEMS: ReadonlyArray<{id: ShowTimerPref; label: string}> = [
  {id: 'on', label: 'On'},
  {id: 'off', label: 'Off'},
];

const getServerTheme = (): ThemePref => 'system';
const getServerTextSize = (): TextSizePref => 'm';
const getServerShowTimer = (): boolean => true;

/**
 * Compact 44px touch-target "Aa" trigger opening an anchored popover with
 * System/Light/Dark theme and S/M/L text size controls. Updates DOM, cookies,
 * and localStorage immediately and persists to the server without resetting
 * active practice or mock session state.
 */
export function ReadingControlsButton({preview = false}: {preview?: boolean}) {
  const [open, setOpen] = useState(false);
  const popoverId = useId();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const theme = useSyncExternalStore(subscribeReadingPrefs, readThemePref, getServerTheme);
  const textSize = useSyncExternalStore(subscribeReadingPrefs, readTextSizePref, getServerTextSize);
  const showTimer = useSyncExternalStore(subscribeReadingPrefs, readShowTimerPref, getServerShowTimer);

  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (target && wrapRef.current && !wrapRef.current.contains(target)) {
        setOpen(false);
      }
    }

    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  function handleThemeChange(next: ThemePref) {
    if (next === theme) return;
    writeThemePref(next);
    if (!preview) {
      void realActions.setReadingPrefsAction({theme: next}).catch(() => {});
    }
  }

  function handleTextSizeChange(next: TextSizePref) {
    if (next === textSize) return;
    writeTextSizePref(next);
    if (!preview) {
      void realActions.setReadingPrefsAction({textSize: next}).catch(() => {});
    }
  }

  function handleShowTimerChange(next: ShowTimerPref) {
    const enabled = next === 'on';
    if (enabled === showTimer) return;
    writeShowTimerPref(enabled);
  }

  // The trigger sits anywhere from the left to the right edge of the bar, so slide the panel
  // back inside the screen when it would be cut off.
  useLayoutEffect(() => {
    const panel = popoverRef.current;
    if (!open || !panel) return;
    const place = () => {
      panel.style.translate = 'none';
      const box = panel.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const shift = box.left < 16 ? 16 - box.left : Math.min(0, width - 16 - box.right);
      panel.style.translate = `${shift}px 0`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  return (
    <div className="q2-reading" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className="q2-reading__trigger"
        aria-label="Reading controls"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={popoverId}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="q2-reading__badge" aria-hidden="true">
          Aa
        </span>
      </button>
      {open ? (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Reading controls"
          data-reading-popover="true"
          ref={popoverRef}
          className="q2-reading__popover"
        >
          <div className="q2-reading__group">
            <p className="q2-reading__label">Theme</p>
            <SegmentedTabs
              mode="radiogroup"
              size="compact"
              label="Theme"
              className="q2-reading__segmented"
              value={theme}
              onChange={handleThemeChange}
              items={THEME_ITEMS}
            />
          </div>
          <div className="q2-reading__group">
            <p className="q2-reading__label">Text size</p>
            <SegmentedTabs
              mode="radiogroup"
              size="compact"
              label="Text size"
              className="q2-reading__segmented"
              value={textSize}
              onChange={handleTextSizeChange}
              items={TEXT_SIZE_ITEMS}
            />
          </div>
          <div className="q2-reading__group">
            <p className="q2-reading__label">Timer</p>
            <SegmentedTabs
              mode="radiogroup"
              size="compact"
              label="Timer"
              className="q2-reading__segmented q2-reading__segmented--two"
              value={showTimer ? 'on' : 'off'}
              onChange={handleShowTimerChange}
              items={TIMER_ITEMS}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
