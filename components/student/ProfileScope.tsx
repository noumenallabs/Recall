"use client";

import { useLayoutEffect } from "react";
import { purgeAllOfflineDailyPacks } from "../../lib/offline-pack";
import {
  clearGuestRenewalCookie,
  migrateOfflineQueue,
  queueStorageKey,
  readGuestRenewalCookie,
  shouldMigrateGuestQueue,
} from "../../lib/offline-queue";
import {
  syncReadingPrefsToDocument,
  TEXT_SIZE_STORAGE_KEY,
  THEME_STORAGE_KEY,
} from "../../lib/reading-prefs";

// Browser drafts and planner settings live in localStorage, which is shared by every profile on a
// device. Each profile carries an opaque key; when the browser's key differs, the previous
// profile's `recall.` entries are removed before any screen reads them. Layout effects run before
// the passive effects that read drafts, so the clear always wins the race.
const PREFIX = "recall.";
const PROFILE_KEY = "recall.profile";
const AUTH_MODE_KEY = "recall.authMode";
const ONBOARDING_DRAFT_KEY = "recall:onboarding:v1";
const APPEARANCE_KEYS = new Set([THEME_STORAGE_KEY, TEXT_SIZE_STORAGE_KEY]);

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

function readPreviousIsAnonymous(): boolean {
  try {
    const raw = window.localStorage.getItem(AUTH_MODE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { isAnonymous?: boolean };
    return parsed.isAnonymous === true;
  } catch {
    return false;
  }
}

/** Removes every `recall.` entry on this browser, including the profile key, offline packs, and onboarding draft. */
export function clearRecallStorage(): void {
  if (typeof window === "undefined") return;
  clearGuestRenewalCookie();
  try {
    for (const key of recallKeys()) window.localStorage.removeItem(key);
    window.sessionStorage.removeItem(ONBOARDING_DRAFT_KEY);
  } catch {
    // Storage can be blocked; nothing to clear.
  }
  void purgeAllOfflineDailyPacks();
}

export function ProfileScope({
  profile,
  guestMode = false,
  allowSignIn = false,
  isAnonymous = false,
}: {
  profile: string;
  guestMode?: boolean;
  allowSignIn?: boolean;
  isAnonymous?: boolean;
}) {
  useLayoutEffect(() => {
    try {
      const renewalToken = readGuestRenewalCookie();
      if (renewalToken) clearGuestRenewalCookie();
      const authMode = JSON.stringify({ guestMode, allowSignIn, isAnonymous });
      if (window.localStorage.getItem(PROFILE_KEY) === profile) {
        window.localStorage.setItem(AUTH_MODE_KEY, authMode);
        syncReadingPrefsToDocument();
        return;
      }
      const previousProfile = window.localStorage.getItem(PROFILE_KEY);
      const previousIsAnonymous = readPreviousIsAnonymous();
      const shouldMigrate = shouldMigrateGuestQueue({
        previousProfile,
        nextProfile: profile,
        previousIsAnonymous,
        nextIsAnonymous: isAnonymous,
        renewalToken,
      });
      const migratedQueueKey = shouldMigrate ? queueStorageKey(profile) : null;
      if (shouldMigrate && previousProfile) {
        migrateOfflineQueue(previousProfile, profile, window.localStorage);
      }
      for (const key of recallKeys()) {
        if (
          key !== PROFILE_KEY &&
          key !== migratedQueueKey &&
          !APPEARANCE_KEYS.has(key)
        )
          window.localStorage.removeItem(key);
      }
      window.sessionStorage.removeItem(ONBOARDING_DRAFT_KEY);
      window.localStorage.setItem(PROFILE_KEY, profile);
      window.localStorage.setItem(AUTH_MODE_KEY, authMode);
      syncReadingPrefsToDocument();
      void purgeAllOfflineDailyPacks();
    } catch {
      // Storage can be blocked; the app then simply has no saved drafts.
    }
  }, [allowSignIn, guestMode, isAnonymous, profile]);
  return null;
}
