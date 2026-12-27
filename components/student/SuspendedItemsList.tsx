"use client";

import { useEffect, useRef, useState } from "react";
import { Button, LinkButton } from "../ui/Button";
import { Card } from "../ui/Card";
import { EmptyState } from "../ui/EmptyState";
import { Tag } from "../ui/Chip";
import { useAnnouncer } from "../ui/LiveRegion";
import type { SuspendedItemRow } from "../../lib/traps";
import { previewActions, realActions } from "./actions";
import { formatDay } from "./format";

type PendingFocusTarget =
  | { type: "item"; itemId: string }
  | { type: "empty" }
  | null;

export function SuspendedItemsList({
  initialItems,
  preview = false,
}: {
  initialItems: SuspendedItemRow[];
  preview?: boolean;
}) {
  const act = preview ? previewActions : realActions;
  const { announcePolite } = useAnnouncer();
  const [items, setItems] = useState<SuspendedItemRow[]>(initialItems);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pendingFocusRef = useRef<PendingFocusTarget>(null);

  useEffect(() => {
    const target = pendingFocusRef.current;
    if (!target || !containerRef.current) return;
    pendingFocusRef.current = null;
    if (target.type === "item") {
      const buttons = containerRef.current.querySelectorAll<HTMLButtonElement>(
        "button[data-unsuspend-id]",
      );
      for (const btn of buttons) {
        if (btn.dataset.unsuspendId === target.itemId) {
          btn.focus();
          return;
        }
      }
    }
    const fallback = containerRef.current.querySelector<HTMLElement>(
      ".ui-empty__action a, .ui-empty__action button",
    );
    fallback?.focus();
  }, [items]);

  async function restore(itemId: string) {
    if (busyId) return;
    const idx = items.findIndex((item) => item.itemId === itemId);
    const targetItem = idx >= 0 ? items[idx] : null;
    setBusyId(itemId);
    setError(null);
    try {
      const r = await act.unsuspendItemAction(itemId);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      const remaining = items.filter((item) => item.itemId !== itemId);
      if (remaining.length > 0) {
        const nextFocusItem = remaining[idx] ?? remaining[remaining.length - 1];
        pendingFocusRef.current = {
          type: "item",
          itemId: nextFocusItem.itemId,
        };
      } else {
        pendingFocusRef.current = { type: "empty" };
      }
      setItems(remaining);
      announcePolite(
        targetItem
          ? `Restored ${targetItem.title} to practice.`
          : "Card restored to practice.",
      );
    } finally {
      setBusyId(null);
    }
  }

  if (items.length === 0) {
    return (
      <div ref={containerRef}>
        <EmptyState
          title="No paused cards."
          body="When you pause a card during daily practice or study, it stays here until you resume it."
          action={
            <LinkButton href="/practice" variant="secondary">
              Back to practice
            </LinkButton>
          }
        />
      </div>
    );
  }

  return (
    <div ref={containerRef} className="student-section">
      {error ? (
        <p className="student-error" role="alert">
          {error}
        </p>
      ) : null}
      {items.map((item) => (
        <Card as="article" key={item.itemId} className="student-section">
          <div className="student-card-head">
            <div className="student-card-tags">
              {item.subject ? <Tag>{item.subject}</Tag> : null}
              {item.suspendReason === "leech" ? (
                <Tag className="rd-tag-leech">Leech</Tag>
              ) : null}
              {item.suspendReason === "leech" && (item.lapses ?? 0) > 0 ? (
                <Tag>
                  {item.lapses} {item.lapses === 1 ? "lapse" : "lapses"}
                </Tag>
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
              aria-label={`Resume ${item.title}`}
              data-unsuspend-id={item.itemId}
              onClick={() => void restore(item.itemId)}
            >
              Resume
            </Button>
          </div>
        </Card>
      ))}
    </div>
  );
}
