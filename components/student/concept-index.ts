"use client";

import conceptCatalog from "../../lib/concept-catalog-current.json";
import type { ConceptEntry } from "../../lib/concept-search";

// Shared across LogFlow and SettingsForm so the public concept index is fetched once per page load.
let indexRequest: Promise<ConceptEntry[]> | null = null;

export function loadConceptIndex(): Promise<ConceptEntry[]> {
  indexRequest ??= fetch(conceptCatalog.href)
    .then((res) => {
      if (!res.ok) throw new Error("concept index");
      return res.json() as Promise<{ concepts: ConceptEntry[] }>;
    })
    .then((json) => json.concepts)
    .catch((error: unknown) => {
      indexRequest = null;
      throw error;
    });
  return indexRequest;
}
