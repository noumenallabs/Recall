'use client';

import {useCallback, useEffect, useId, useRef, useState} from 'react';
import type {MouseEvent, ReactNode, SyntheticEvent} from 'react';
import {X} from 'lucide-react';
import {cx} from './cx';
import {restoreDialogFocus, useDialogFocusTrap} from './useDialogFocusTrap';

const DEFAULT_FALLBACK_SELECTORS = ['main', '[role="main"]', 'h1'] as const;

export type SheetProps = {
  open: boolean;
  onClose: () => void;
  /** Optional cancelable check before user-initiated dismissal (close button, backdrop, Escape). Return false to keep open. */
  beforeClose?: () => boolean;
  title: ReactNode;
  leading?: ReactNode;
  children?: ReactNode;
  className?: string;
  dataExamTool?: string;
  fallbackFocusSelector?: string | readonly string[];
};

/** A bottom sheet built on the native dialog element, which provides the modal focus trap. */
export function Sheet({
  open,
  onClose,
  beforeClose,
  title,
  leading,
  children,
  className,
  dataExamTool,
  fallbackFocusSelector = DEFAULT_FALLBACK_SELECTORS,
}: SheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const [fallbackTrap, setFallbackTrap] = useState(false);
  const titleId = useId();

  const closeDialog = useCallback(() => {
    if (beforeClose && beforeClose() === false) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (typeof dialog.close === 'function') {
      if (dialog.open) dialog.close();
    } else if (dialog.hasAttribute('open')) {
      dialog.removeAttribute('open');
      setFallbackTrap(false);
      onClose();
    }
  }, [beforeClose, onClose]);

  useDialogFocusTrap({
    active: fallbackTrap,
    containerRef: dialogRef,
    onEscape: closeDialog,
    fallbackFocusSelector,
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open && !dialog.hasAttribute('open')) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      wasOpenRef.current = true;
      if (typeof dialog.showModal === 'function') {
        setFallbackTrap(false);
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
        setFallbackTrap(true);
      }
    } else if (!open && (dialog.open || dialog.hasAttribute('open'))) {
      if (typeof dialog.close === 'function' && dialog.open) {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
        setFallbackTrap(false);
      }
    }
  }, [open]);

  function handleClose() {
    setFallbackTrap(false);
    const prev = previousFocusRef.current;
    previousFocusRef.current = null;
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = false;
    onClose();
    if (
      wasOpen &&
      !fallbackTrap &&
      (!prev || !prev.isConnected || document.activeElement === document.body || document.activeElement === document.documentElement)
    ) {
      restoreDialogFocus(prev, fallbackFocusSelector, dialogRef.current);
    }
  }

  function onCancel(event: SyntheticEvent<HTMLDialogElement>) {
    if (beforeClose && beforeClose() === false) {
      event.preventDefault();
    }
  }

  function onClick(event: MouseEvent<HTMLDialogElement>) {
    // A click on the backdrop lands on the dialog itself, outside its content box.
    if (event.target === event.currentTarget) closeDialog();
  }

  return (
    <dialog
      ref={dialogRef}
      className={cx('ui-sheet', className)}
      data-exam-tool={dataExamTool}
      aria-labelledby={titleId}
      aria-modal={fallbackTrap ? 'true' : undefined}
      onCancel={onCancel}
      onClose={handleClose}
      onClick={onClick}
    >
      <div className="ui-sheet__head">
        <div className="ui-sheet__head-main">
          {leading}
          <h2 id={titleId} className="ui-sheet__title">{title}</h2>
        </div>
        <button type="button" className="ui-sheet__close" aria-label="Close" onClick={closeDialog}>
          <X size={20} aria-hidden="true" focusable="false" />
        </button>
      </div>
      <div className="ui-sheet__body">{children}</div>
    </dialog>
  );
}
