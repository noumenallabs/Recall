'use client';

import {useLayoutEffect} from 'react';

// Browser drafts and planner settings live in localStorage, which is shared by every profile on a
// device. Each profile carries an opaque key; when the browser's key differs, the previous
// profile's `recall.` entries are removed before any screen reads them. Layout effects run before
// the passive effects that read drafts, so the clear always wins the race.
const PREFIX = 'recall.';
const PROFILE_KEY = 'recall.profile';
const ONBOARDING_DRAFT_KEY = 'recall:onboarding:v1';

function recallKeys(): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(PREFIX)) keys.push(key);
    }
  } catch {
    // Storage can be blocked; there is nothing to clear.
  }
  return keys;
}

/** Removes every `recall.` entry on this browser, including the profile key and onboarding draft. */
export function clearRecallStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const key of recallKeys()) window.localStorage.removeItem(key);
    window.sessionStorage.removeItem(ONBOARDING_DRAFT_KEY);
  } catch {
    // Storage can be blocked; nothing to clear.
  }
}

export function ProfileScope({profile}: {profile: string}) {
  useLayoutEffect(() => {
    try {
      if (window.localStorage.getItem(PROFILE_KEY) === profile) return;
      for (const key of recallKeys()) {
        if (key !== PROFILE_KEY) window.localStorage.removeItem(key);
      }
      window.sessionStorage.removeItem(ONBOARDING_DRAFT_KEY);
      window.localStorage.setItem(PROFILE_KEY, profile);
    } catch {
      // Storage can be blocked; the app then simply has no saved drafts.
    }
  }, [profile]);
  return null;
}
