'use client';

import conceptCatalog from '../../lib/concept-catalog-current.json';
import {useEffect, useMemo, useState} from 'react';
import {searchConcepts, type ConceptEntry} from '../../lib/concept-search';
import type {BankSearchQuestion, BankSearchSubject, PyqExam} from '../../lib/traps';

export const PYQ_LABELS: Record<PyqExam, string> = {
  neet_pg: 'NEET PG',
  ini_cet: 'INI-CET',
  fmge: 'FMGE',
};

export function formatPyqTag(exam: PyqExam | null | undefined, year: number | null | undefined): string | null {
  if (!exam) return null;
  const label = PYQ_LABELS[exam];
  return year ? `${label} ${year}` : label;
}

const KNOWN_SUBJECTS: readonly string[] = [
  'Anatomy',
  'Physiology',
  'Biochemistry',
  'Pathology',
  'Microbiology',
  'Pharmacology',
  'Forensic Medicine',
  'Community Medicine',
  'ENT',
  'Ophthalmology',
  'Medicine',
  'Surgery',
  'Obstetrics & Gynaecology',
  'Pediatrics',
  'Orthopaedics',
  'Dermatology',
  'Psychiatry',
  'Anaesthesia',
  'Radiology',
];

let conceptIndexPromise: Promise<ConceptEntry[]> | null = null;
export function loadConceptIndex(): Promise<ConceptEntry[]> {
  conceptIndexPromise ??= fetch(conceptCatalog.href)
    .then((res) => {
      if (!res.ok) throw new Error('concept index');
      return res.json() as Promise<{concepts: ConceptEntry[]}>;
    })
    .then((json) => json.concepts)
    .catch((err: unknown) => {
      conceptIndexPromise = null;
      throw err;
    });
  return conceptIndexPromise;
}

type ServerState = {
  term: string;
  subjects: BankSearchSubject[];
  concepts: ConceptEntry[];
  questions: BankSearchQuestion[];
};

const EMPTY_SERVER: ServerState = {term: '', subjects: [], concepts: [], questions: []};

/**
 * Combines static concept search (lib/concept-search.ts), live released concept labels
 * (/api/released-concept-labels), and Postgres full-text search (/api/bank-search)
 * across subjects, released concepts, and published question stems.
 */
export function useBankSearch(
  query: string,
  options?: {
    enabled?: boolean;
    limit?: number;
    preloadCatalog?: boolean;
  },
) {
  const enabled = options?.enabled ?? true;
  const limit = options?.limit ?? 8;
  const preloadCatalog = options?.preloadCatalog ?? false;

  const [index, setIndex] = useState<ConceptEntry[] | null>(null);
  const [server, setServer] = useState<ServerState>(EMPTY_SERVER);
  const [loading, setLoading] = useState(false);

  const term = query.trim();

  useEffect(() => {
    if (!enabled) return;
    if (!preloadCatalog && term.length < 2) return;
    if (index !== null) return;
    let cancelled = false;
    loadConceptIndex()
      .then((list) => {
        if (!cancelled) setIndex(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [enabled, preloadCatalog, term.length, index]);

  useEffect(() => {
    if (!enabled || term.length < 2 || term.length > 80) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const [bankRes, labelsRes] = await Promise.allSettled([
          fetch('/api/bank-search', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            cache: 'no-store',
            body: JSON.stringify({q: term, limit}),
            signal: controller.signal,
          }),
          fetch('/api/released-concept-labels', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            cache: 'no-store',
            body: JSON.stringify({q: term}),
            signal: controller.signal,
          }),
        ]);

        if (controller.signal.aborted) return;

        let subjects: BankSearchSubject[] = [];
        let ftsConcepts: ConceptEntry[] = [];
        let questions: BankSearchQuestion[] = [];
        if (bankRes.status === 'fulfilled' && bankRes.value.ok) {
          const data = (await bankRes.value.json()) as {
            subjects?: BankSearchSubject[];
            concepts?: ConceptEntry[];
            questions?: BankSearchQuestion[];
          };
          subjects = Array.isArray(data.subjects) ? data.subjects : [];
          ftsConcepts = Array.isArray(data.concepts) ? data.concepts : [];
          questions = Array.isArray(data.questions) ? data.questions : [];
        }

        let releasedLabels: ConceptEntry[] = [];
        if (labelsRes.status === 'fulfilled' && labelsRes.value.ok) {
          const data = (await labelsRes.value.json()) as {concepts?: ConceptEntry[]};
          releasedLabels = Array.isArray(data.concepts) ? data.concepts : [];
        }

        const seen = new Set<string>();
        const mergedServerConcepts: ConceptEntry[] = [];
        for (const c of [...releasedLabels, ...ftsConcepts]) {
          if (!seen.has(c.id)) {
            seen.add(c.id);
            mergedServerConcepts.push(c);
          }
        }

        setServer({term, subjects, concepts: mergedServerConcepts, questions});
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, limit, term]);

  const currentServer = term.length >= 2 && server.term === term ? server : EMPTY_SERVER;

  const subjects = useMemo<BankSearchSubject[]>(() => {
    if (term.length === 0) return [];
    if (currentServer.subjects.length > 0) return currentServer.subjects;
    const lower = term.toLowerCase();
    return KNOWN_SUBJECTS.filter((s) => s.toLowerCase().includes(lower))
      .slice(0, limit)
      .map((subject) => ({subject, total: 0}));
  }, [currentServer.subjects, limit, term]);

  const concepts = useMemo<ConceptEntry[]>(() => {
    if (term.length < 2) return [];
    const staticMatches = index ? searchConcepts(index, term, limit) : [];
    const liveMatches = currentServer.concepts;
    const seen = new Set<string>();
    const out: ConceptEntry[] = [];
    for (const c of [...liveMatches, ...staticMatches]) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        out.push(c);
        if (out.length >= limit) break;
      }
    }
    return out;
  }, [currentServer.concepts, index, limit, term]);

  const questions = currentServer.questions;
  const searching = enabled && term.length >= 2 && (loading || server.term !== term);

  return {
    term,
    subjects,
    concepts,
    questions,
    searching,
    preload: () => {
      if (!index) void loadConceptIndex().then(setIndex).catch(() => {});
    },
  };
}
