'use client';

import {useEffect, useId, useRef} from 'react';
import type {MouseEvent, ReactNode} from 'react';
import {X} from 'lucide-react';
import {cx} from './cx';

export type SheetProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children?: ReactNode;
  className?: string;
};

/** A bottom sheet built on the native dialog element, which provides the modal focus trap. */
export function Sheet({open, onClose, title, children, className}: SheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function onClick(event: MouseEvent<HTMLDialogElement>) {
    // A click on the backdrop lands on the dialog itself, outside its content box.
    if (event.target === event.currentTarget) dialogRef.current?.close();
  }

  return (
    <dialog
      ref={dialogRef}
      className={cx('ui-sheet', className)}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={onClick}
    >
      <div className="ui-sheet__head">
        <h2 id={titleId} className="ui-sheet__title">{title}</h2>
        <button type="button" className="ui-sheet__close" aria-label="Close" onClick={() => dialogRef.current?.close()}>
          <X size={20} aria-hidden="true" focusable="false" />
        </button>
      </div>
      <div className="ui-sheet__body">{children}</div>
    </dialog>
  );
}
