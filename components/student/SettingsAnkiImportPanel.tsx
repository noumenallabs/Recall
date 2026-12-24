'use client';

import {useRef, useState} from 'react';
import type {ChangeEvent} from 'react';
import Link from 'next/link';
import {Button} from '../ui/Button';
import {useAnnouncer} from '../ui/LiveRegion';
import type {Subject} from '../../lib/traps';
import {
  MAX_APKG_BYTES,
  MAX_CSV_TSV_BYTES,
  MAX_IMPORT_ROWS,
  deterministicRequestKey,
  fetchReleasedConceptLabels,
  matchImportRows,
  parseAnkiTsv,
  submitBatchEntries,
  supplementUnmatchedWithReleased,
  type BatchEntryInput,
  type MatchedImportRow,
  type ParsedImportRow,
} from '../../lib/bulk-import';
import {PREVIEW_INDEX, previewActions, realActions} from './actions';
import {BulkImportReview, type RowSaveState} from './BulkImportReview';
import {loadConceptIndex} from './concept-index';
import {todayLocal} from './format';

export type SettingsAnkiImportPanelProps = {
  subjects: readonly Subject[];
  preview: boolean;
};

export function SettingsAnkiImportPanel({subjects, preview}: SettingsAnkiImportPanelProps) {
  const act = preview ? previewActions : realActions;
  const {announceAssertive, announcePolite} = useAnnouncer();

  const ankiFileRef = useRef<HTMLInputElement | null>(null);
  const [ankiParsing, setAnkiParsing] = useState(false);
  const [ankiError, setAnkiError] = useState<{error: string; recovery: string} | null>(null);
  const [ankiDeckName, setAnkiDeckName] = useState('Anki import');
  const [ankiBatchKey, setAnkiBatchKey] = useState<string | null>(null);
  const [ankiGtId, setAnkiGtId] = useState<string | null>(null);
  const [ankiRows, setAnkiRows] = useState<MatchedImportRow[] | null>(null);
  const [ankiTruncated, setAnkiTruncated] = useState<{shown: number; total: number} | null>(null);
  const [ankiSaving, setAnkiSaving] = useState(false);
  const [ankiRowStatus, setAnkiRowStatus] = useState<Record<string, {state: RowSaveState; error?: string | null}>>({});
  const [ankiDoneNotice, setAnkiDoneNotice] = useState<string | null>(null);

  function reportAnkiError(error: string, recovery: string) {
    setAnkiError({error, recovery});
    announceAssertive(`${error} ${recovery}`);
  }

  async function matchAnkiCards(
    cards: ParsedImportRow[],
    deckName: string,
    truncatedInfo: {shown: number; total: number} | null,
  ) {
    let index = preview ? PREVIEW_INDEX : null;
    if (!index) {
      try {
        index = await loadConceptIndex();
      } catch {
        index = [];
      }
    }
    const batchNs = `anki-${deckName}-${todayLocal()}`;
    let matched = matchImportRows(cards, index, subjects, {namespace: batchNs});
    if (!preview) {
      matched = await supplementUnmatchedWithReleased(matched, fetchReleasedConceptLabels);
    }
    setAnkiDeckName(deckName.slice(0, 60) || 'Anki import');
    setAnkiBatchKey(deterministicRequestKey(batchNs, `${cards.length}:${cards[0]?.rawText ?? ''}`));
    setAnkiGtId(null);
    setAnkiRows(matched);
    setAnkiTruncated(truncatedInfo);
    setAnkiRowStatus({});
    setAnkiDoneNotice(null);
  }

  async function handleAnkiFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setAnkiError(null);
    setAnkiDoneNotice(null);
    const lower = file.name.toLowerCase();
    const isApkg = lower.endsWith('.apkg');
    const isText = lower.endsWith('.tsv') || lower.endsWith('.txt');

    if (!isApkg && !isText) {
      reportAnkiError(
        'Unsupported file type.',
        'Upload an Anki packaged deck (.apkg) or tab-separated notes file (.tsv or .txt).',
      );
      return;
    }

    if (isApkg && file.size > MAX_APKG_BYTES) {
      reportAnkiError(
        'This .apkg file exceeds the 10 MB limit.',
        'Export a smaller deck without media, or export notes as a .tsv text file (up to 1 MB).',
      );
      return;
    }

    if (isText && file.size > MAX_CSV_TSV_BYTES) {
      reportAnkiError(
        'This text file exceeds the 1 MB limit.',
        'Split your Anki export into batches of up to 60 cards and try again.',
      );
      return;
    }

    setAnkiParsing(true);
    try {
      if (isText) {
        const text = await file.text();
        const parsed = parseAnkiTsv(text, MAX_IMPORT_ROWS);
        if (!parsed.ok) {
          reportAnkiError(parsed.error, parsed.recovery);
          return;
        }
        const deckTitle = file.name.replace(/\.(tsv|txt)$/i, '').trim() || 'Anki import';
        await matchAnkiCards(
          parsed.rows,
          deckTitle,
          parsed.truncated ? {shown: parsed.rows.length, total: parsed.totalFound} : null,
        );
      } else {
        const form = new FormData();
        form.append('file', file);
        const res = await fetch('/api/anki/parse', {method: 'POST', body: form});
        const data = (await res.json().catch(() => null)) as
          | {deckName: string; cards: ParsedImportRow[]; totalFound: number; truncated: boolean}
          | {error?: string; recovery?: string}
          | null;
        if (!res.ok || !data || !('cards' in data)) {
          reportAnkiError(
            (data && 'error' in data && data.error) || 'Could not read this .apkg archive.',
            (data && 'recovery' in data && data.recovery) ||
              'In Anki Desktop, export with "Support older Anki versions" checked, or export as a .tsv text file.',
          );
          return;
        }
        await matchAnkiCards(
          data.cards,
          data.deckName || 'Anki import',
          data.truncated ? {shown: data.cards.length, total: data.totalFound} : null,
        );
      }
    } catch {
      reportAnkiError(
        'Could not read the selected Anki file.',
        'Try again or export notes from Anki as a tab-separated .tsv file.',
      );
    } finally {
      setAnkiParsing(false);
    }
  }

  function updateAnkiRow(id: string, patch: Partial<MatchedImportRow>) {
    setAnkiRows((prev) => (prev ? prev.map((r) => (r.id === id ? {...r, ...patch} : r)) : prev));
  }

  function toggleAllAnkiRows(selected: boolean) {
    setAnkiRows((prev) =>
      prev
        ? prev.map((r) => (ankiRowStatus[r.id]?.state === 'saved' ? r : {...r, selected}))
        : prev,
    );
  }

  async function submitAnkiImport(onlyFailed = false) {
    if (!ankiRows || ankiSaving) return;
    const targets = ankiRows.filter((r) => {
      if (!r.selected) return false;
      if (r.conceptId === null && !r.notListedSubject) return false;
      const st = ankiRowStatus[r.id]?.state;
      if (st === 'saved') return false;
      return onlyFailed ? st === 'failed' : true;
    });
    if (targets.length === 0) return;

    setAnkiSaving(true);
    setAnkiError(null);

    let gtId = ankiGtId;
    if (!gtId) {
      const gtRes = await act.logGtAction({
        platform: 'Anki',
        name: ankiDeckName.slice(0, 80) || 'Anki import',
        takenOn: todayLocal(),
        nextOn: null,
        answered: null,
        flagged: null,
        requestKey: ankiBatchKey,
      });
      if (!gtRes.ok) {
        setAnkiSaving(false);
        reportAnkiError(gtRes.message, 'Try again once your session is active.');
        return;
      }
      gtId = gtRes.data;
      setAnkiGtId(gtId);
    }

    const nextStatus: Record<string, {state: RowSaveState; error?: string | null}> = {...ankiRowStatus};
    for (const row of targets) {
      nextStatus[row.id] = {state: 'saving'};
    }
    setAnkiRowStatus(nextStatus);

    const batchInputs: BatchEntryInput[] = targets.map((row) => ({
      id: row.id,
      requestKey: row.requestKey,
      gtId,
      conceptId: row.conceptId,
      notListedSubject: row.conceptId ? null : row.notListedSubject,
      questionNo: null,
      keyDisputed: false,
    }));

    const settled = await submitBatchEntries(batchInputs, act.addEntryAction, {
      concurrency: 3,
      onRowSettled: (res) => {
        setAnkiRowStatus((prev) => ({
          ...prev,
          [res.id]: {state: res.ok ? 'saved' : 'failed', error: res.error},
        }));
      },
    });

    setAnkiSaving(false);
    const failed = settled.filter((r) => !r.ok).length;
    const saved = settled.filter((r) => r.ok).length;
    if (failed === 0) {
      setAnkiRows(null);
      setAnkiTruncated(null);
      setAnkiRowStatus({});
      const msg = `Imported ${saved} ${saved === 1 ? 'trap' : 'traps'} from "${ankiDeckName}" into Recall.`;
      setAnkiDoneNotice(msg);
      announcePolite(msg);
    }
  }

  return (
    <div className="rd-set-expand">
      <input
        ref={ankiFileRef}
        type="file"
        accept=".apkg,.tsv,.txt,text/tab-separated-values,text/plain"
        className="sr-only"
        id="anki-import-file"
        onChange={(e) => void handleAnkiFile(e)}
      />
      {ankiRows === null ? (
        <div className="rd-bulk-panel">
          <p className="ui-small student-muted" style={{margin: 0}}>
            Upload a legacy Anki deck (.apkg, up to 10 MB) or tab-separated notes (.tsv / .txt, up to 1 MB).
            HTML is stripped and nothing is saved until you confirm.
          </p>
          <div>
            <Button
              type="button"
              variant="secondary"
              loading={ankiParsing}
              onClick={() => ankiFileRef.current?.click()}
            >
              {ankiParsing ? 'Reading Anki deck…' : 'Choose .apkg or .tsv file'}
            </Button>
          </div>
          {ankiDoneNotice ? (
            <p className="student-notice">
              {ankiDoneNotice} <Link href="/traps">View traps</Link>
            </p>
          ) : null}
          {ankiError ? (
            <div className="rd-bulk-review__alert">
              <p className="student-error" style={{margin: 0}}>{ankiError.error}</p>
              <p className="ui-small student-muted" style={{margin: 0}}>{ankiError.recovery}</p>
            </div>
          ) : null}
        </div>
      ) : (
        <BulkImportReview
          rows={ankiRows}
          subjects={subjects}
          mode="anki"
          saving={ankiSaving}
          truncatedInfo={ankiTruncated}
          rowStatus={ankiRowStatus}
          confirmLabel={`Import ${ankiRows.filter((r) => r.selected && (r.conceptId !== null || r.notListedSubject !== null)).length} traps`}
          onChangeRow={updateAnkiRow}
          onToggleAll={toggleAllAnkiRows}
          onConfirm={() => void submitAnkiImport(false)}
          onRetryFailed={() => void submitAnkiImport(true)}
          onCancel={() => {
            setAnkiRows(null);
            setAnkiRowStatus({});
            setAnkiTruncated(null);
            setAnkiGtId(null);
          }}
        />
      )}
    </div>
  );
}
