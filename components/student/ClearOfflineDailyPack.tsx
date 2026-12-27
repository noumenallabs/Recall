"use client";

import { useEffect } from "react";
import { clearOfflineDailyPack } from "../../lib/offline-pack";

function currentProfileScope(): string {
  if (typeof window === "undefined") return "default";
  try {
    return window.localStorage.getItem("recall.profile") || "default";
  } catch {
    return "default";
  }
}

/** Clears the active profile's cached offline daily pack once mounted in the browser. */
export function ClearOfflineDailyPack() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    void clearOfflineDailyPack({ scopeKey: currentProfileScope() });
  }, []);
  return null;
}
