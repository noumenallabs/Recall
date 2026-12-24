'use client';

import {useState} from 'react';
import {Button, EmptyState, LinkButton, Tag} from '../ui';
import type {SuspendedItemRow} from '../../lib/traps';
import {previewActions, realActions} from './actions';
import {formatDay} from './format';

export function SuspendedItemsList({initialItems, preview = false}: {initialItems: SuspendedItemRow[]; preview?: boolean}) {
  const act = preview ? previewActions : realActions;
  const [items, setItems] = useState<SuspendedItemRow[]>(initialItems);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function restore(itemId: string) {
    if (busyId) return;
    setBusyId(itemId);
    setError(null);
    try {
      const r = await act.unsuspendItemAction(itemId);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      setItems((prev) => prev.filter((item) => item.itemId !== itemId));
    } finally {
      setBusyId(null);
    }
  }

  if (items.length === 0) {
    return (
      <EmptyState
        title="No paused cards."
        body="When you suspend a question during daily practice or study, it stays here until you restore it."
        action={<LinkButton href="/practice" variant="secondary">Back to practice</LinkButton>}
      />
    );
  }

  return (
    <div className="student-section">
      {error ? <p className="student-error" role="alert">{error}</p> : null}
      {items.map((item) => (
        <article key={item.itemId} className="ui-card student-section">
          <div className="student-card-head">
            <div className="student-card-tags">
              {item.subject ? <Tag>{item.subject}</Tag> : null}
              {item.suspendReason === 'leech' ? <Tag className="rd-tag-leech">Leech</Tag> : null}
              {item.suspendReason === 'leech' && (item.lapses ?? 0) > 0 ? (
                <Tag>{item.lapses} {item.lapses === 1 ? 'lapse' : 'lapses'}</Tag>
              ) : null}
            </div>
            <span className="ui-small student-muted">
              Paused {formatDay(item.suspendedAt.slice(0, 10))}
            </span>
          </div>
          <p className="student-row__title">{item.title}</p>
          <p className="ui-small student-muted">{item.stemPreview}</p>
          <div>
            <Button
              variant="secondary"
              size="md"
              loading={busyId === item.itemId}
              onClick={() => void restore(item.itemId)}
            >
              Un-suspend
            </Button>
          </div>
        </article>
      ))}
    </div>
  );
}
