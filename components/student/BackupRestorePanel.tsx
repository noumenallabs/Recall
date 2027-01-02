'use client';

import {useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import {Button} from '../ui/Button';
import {useAnnouncer} from '../ui/LiveRegion';
import {
  formatBackupByteSize,
  formatRestoreSummaryText,
  MAX_BACKUP_BYTES,
  type BackupRestoreResult,
  type RestoreMode,
} from '../../lib/backup-restore';
import {writeTextSizePref, writeThemePref} from '../../lib/reading-prefs';
import {clearRecallStorage} from './ProfileScope';
import {clearOfflineDailyPack} from '../../lib/offline-pack';

function ValidCheckIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

const MODE_OPTIONS: readonly {
  id: RestoreMode;
  title: string;
  description: string;
}[] = [
  {
    id: 'merge',
    title: 'Merge with current profile',
    description: 'Adds missing history and keeps the newest notes and schedules.',
  },
  {
    id: 'replace',
    title: 'Replace current profile',
    description: 'Clears current data before restoring. Requires confirmation.',
  },
  {
    id: 'settings',
    title: 'Settings only',
    description: 'Applies exam target, retention, caps, and theme without touching history.',
  },
];

function fmtCount(n: number): string {
  return n.toLocaleString('en-IN');
}

export function BackupRestorePanel() {
  const router = useRouter();
  const {announcePolite, announceAssertive} = useAnnouncer();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [validating, setValidating] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [preview, setPreview] = useState<BackupRestoreResult | null>(null);
  const [mode, setMode] = useState<RestoreMode>('merge');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [error, setError] = useState<{message: string; recovery?: string} | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  function openFilePicker() {
    fileInputRef.current?.click();
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    // Reset input value so picking the same file again triggers onChange
    event.target.value = '';
    if (!file) return;

    setError(null);
    setSuccessMessage(null);
    setPreview(null);
    setConfirmReplace(false);
    setMode('merge');
    setSelectedFile(file);

    if (file.size > MAX_BACKUP_BYTES) {
      const msg = 'This backup file exceeds the 5 MB limit.';
      setError({
        message: msg,
        recovery: 'Choose an unmodified recall-my-data.json file under 5 MB.',
      });
      announceAssertive(msg);
      return;
    }

    setValidating(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('mode', 'merge');
      formData.append('dryRun', 'true');

      const response = await fetch('/settings/restore', {
        method: 'POST',
        body: formData,
        cache: 'no-store',
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || typeof data !== 'object' || !('counts' in data)) {
        const msg =
          (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string' && data.error) ||
          'Could not validate this backup file.';
        const recovery =
          data && typeof data === 'object' && 'recovery' in data && typeof data.recovery === 'string'
            ? data.recovery
            : 'Choose a recall-my-data.json file downloaded from Recall Settings.';
        setError({message: msg, recovery});
        announceAssertive(msg);
        return;
      }

      setPreview(data as BackupRestoreResult);
      announcePolite('Backup file validated. Choose a restore mode to continue.');
    } catch {
      const msg = 'Could not check this backup file. Check your connection and try again.';
      setError({message: msg});
      announceAssertive(msg);
    } finally {
      setValidating(false);
    }
  }

  async function handleRestore() {
    if (!selectedFile || !preview || restoring) return;
    if (mode === 'replace' && !confirmReplace) return;

    setRestoring(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('mode', mode);
      formData.append('dryRun', 'false');
      if (mode === 'replace') {
        formData.append('confirmReplace', 'true');
      }

      const response = await fetch('/settings/restore', {
        method: 'POST',
        body: formData,
        cache: 'no-store',
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || typeof data !== 'object' || !('counts' in data)) {
        const msg =
          (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string' && data.error) ||
          'Could not restore this backup. Your existing profile was not changed.';
        const recovery =
          data && typeof data === 'object' && 'recovery' in data && typeof data.recovery === 'string'
            ? data.recovery
            : undefined;
        setError({message: msg, recovery});
        announceAssertive(msg);
        return;
      }

      const restored = data as BackupRestoreResult;
      if (restored.appliedPrefs?.theme) {
        writeThemePref(restored.appliedPrefs.theme);
      }
      if (restored.appliedPrefs?.textSize) {
        writeTextSizePref(restored.appliedPrefs.textSize);
      }
      if (mode === 'replace') {
        clearRecallStorage();
        void clearOfflineDailyPack().catch(() => {});
      }

      const summary = formatRestoreSummaryText(restored);
      setSuccessMessage(summary);
      setConfirmReplace(false);
      announcePolite(summary);
      router.refresh();
    } catch {
      const msg = 'Could not restore this backup. Check your connection and try again.';
      setError({message: msg});
      announceAssertive(msg);
    } finally {
      setRestoring(false);
    }
  }

  const versionBadge = preview
    ? preview.schemaVersion !== null
      ? `Valid backup (v${preview.schemaVersion})`
      : 'Valid backup (legacy)'
    : null;

  const canSubmit = Boolean(selectedFile && preview && !validating && !restoring && (mode !== 'replace' || confirmReplace));

  return (
    <div className="rd-set-expand rd-set-restore-panel" id="restore-backup-panel">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="sr-only"
        aria-label="Choose recall-my-data.json backup file"
        onChange={(e) => void handleFileChange(e)}
      />

      {!preview ? (
        <div className="rd-set-restore-upload">
          <div className="rd-set-restore-upload__row">
            <Button
              type="button"
              variant="secondary"
              size="md"
              loading={validating}
              disabled={validating}
              onClick={openFilePicker}
            >
              {validating ? 'Checking backup…' : selectedFile ? 'Choose another file' : 'Choose backup file'}
            </Button>
            <span className="rd-set-meta">
              {selectedFile
                ? `${selectedFile.name} · ${formatBackupByteSize(selectedFile.size)}`
                : 'Accepts recall-my-data.json up to 5 MB.'}
            </span>
          </div>
        </div>
      ) : (
        <>
          <div className="rd-set-restore-filebar">
            <span className="rd-set-restore-filebar__name">
              {selectedFile?.name ?? 'recall-my-data.json'} · {formatBackupByteSize(selectedFile?.size ?? 0)}
            </span>
            <div className="rd-set-restore-filebar__meta">
              <span className="rd-set-restore-valid">
                <ValidCheckIcon />
                <span>{versionBadge}</span>
              </span>
              <button
                type="button"
                className="rd-set-restore-change ui-tactile"
                disabled={validating || restoring}
                onClick={openFilePicker}
              >
                Change file
              </button>
            </div>
          </div>

          <div className="rd-set-restore-counts" aria-label="Backup contents preview">
            <div>{fmtCount(preview.counts.attempts)} {preview.counts.attempts === 1 ? 'attempt' : 'attempts'}</div>
            <div>{fmtCount(preview.counts.schedule)} scheduled {preview.counts.schedule === 1 ? 'card' : 'cards'}</div>
            <div>
              {fmtCount(preview.counts.questionNotes)} question {preview.counts.questionNotes === 1 ? 'note' : 'notes'} &amp;{' '}
              {fmtCount(preview.counts.questionHighlights)} {preview.counts.questionHighlights === 1 ? 'highlight' : 'highlights'}
            </div>
            <div>
              {fmtCount(preview.counts.bookmarkTags)} bookmark {preview.counts.bookmarkTags === 1 ? 'tag' : 'tags'}
              {preview.counts.savedItemTags > 0 ? ` · ${fmtCount(preview.counts.savedItemTags)} saved` : ''}
            </div>
            <div>
              {fmtCount(preview.counts.gtLogs)} GT {preview.counts.gtLogs === 1 ? 'log' : 'logs'} &amp;{' '}
              {fmtCount(preview.counts.entries)} {preview.counts.entries === 1 ? 'entry' : 'entries'}
            </div>
            <div>
              {fmtCount(preview.counts.studentConcepts)} {preview.counts.studentConcepts === 1 ? 'concept' : 'concepts'}
              {preview.counts.diagnostics > 0
                ? ` · ${fmtCount(preview.counts.diagnostics)} ${preview.counts.diagnostics === 1 ? 'diagnostic' : 'diagnostics'}`
                : ''}
            </div>
            {preview.counts.flashcards > 0 ? (
              <div>
                {fmtCount(preview.counts.flashcards)} {preview.counts.flashcards === 1 ? 'flashcard' : 'flashcards'} in{' '}
                {fmtCount(preview.counts.flashcardDecks)} {preview.counts.flashcardDecks === 1 ? 'deck' : 'decks'}
              </div>
            ) : null}
            <div>{fmtCount(preview.counts.prefs)} study {preview.counts.prefs === 1 ? 'preference' : 'preferences'}</div>
            {preview.skipped.total > 0 ? (
              <div className="rd-set-restore-counts__warn">
                {fmtCount(preview.skipped.total)} retired {preview.skipped.total === 1 ? 'record' : 'records'} will be skipped
              </div>
            ) : null}
          </div>

          <fieldset className="rd-set-restore-modes">
            <legend className="sr-only">Restore mode</legend>
            {MODE_OPTIONS.map((opt) => {
              const checked = mode === opt.id;
              return (
                <label
                  key={opt.id}
                  className={`rd-set-restore-mode ui-tactile${checked ? ' rd-set-restore-mode--selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="restore_mode"
                    value={opt.id}
                    className="rd-set-restore-radio ui-tactile"
                    checked={checked}
                    disabled={restoring}
                    onChange={() => {
                      setMode(opt.id);
                      if (opt.id !== 'replace') setConfirmReplace(false);
                      setError(null);
                    }}
                  />
                  <span className="rd-set-restore-mode__body">
                    <span className="rd-set-restore-mode__title">{opt.title}</span>
                    <span className="rd-set-meta rd-set-restore-mode__desc">{opt.description}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>

          {mode === 'replace' ? (
            <label className="rd-set-restore-confirm ui-tactile">
              <input
                type="checkbox"
                className="rd-set-anki-checkbox"
                checked={confirmReplace}
                disabled={restoring}
                onChange={(e) => setConfirmReplace(e.target.checked)}
              />
              <span>I understand this will replace my current study history and settings.</span>
            </label>
          ) : null}

          <div className="rd-set-restore-actions">
            <Button
              type="button"
              variant="primary"
              size="md"
              loading={restoring}
              disabled={!canSubmit}
              onClick={() => void handleRestore()}
            >
              Restore backup
            </Button>
          </div>
        </>
      )}

      {error ? (
        <div role="alert" className="rd-set-restore-alert rd-set-restore-alert--error">
          <p className="rd-set-restore-alert__title">{error.message}</p>
          {error.recovery ? <p className="rd-set-meta rd-set-restore-alert__sub">{error.recovery}</p> : null}
        </div>
      ) : null}

      {successMessage ? (
        <div role="status" className="rd-set-restore-alert rd-set-restore-alert--ok">
          <p className="rd-set-restore-alert__title">{successMessage}</p>
        </div>
      ) : null}
    </div>
  );
}
