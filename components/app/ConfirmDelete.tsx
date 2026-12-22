"use client";

/**
 * Nothing in Rahat is deleted on one press (the owner, 22 December 2026).
 * Every control that deletes opens this one box first: it names what will
 * go, asks "Do you still want to delete it?", and has a button that confirms
 * beside one that goes back. `lib/delete-confirm-lint.test.ts` fails when a
 * delete skips it.
 *
 * Three ways in, all drawing the same box:
 *   - `ConfirmDelete`: a quiet "Delete" or "Remove" button and its box
 *     (`ConfirmDeleteSave` is the same for a page drawn on the server);
 *   - `useDeleteConfirm`: for a toolbar, a menu or any other control of its
 *     own, which calls `askDelete({ what, onConfirm })`;
 *   - `DeleteDialog`: the box alone, when the screen holds what is open.
 *
 * Cancel holds the focus when the box opens and Escape goes back: the safe
 * answer is the easy one.
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { flushSync } from "react-dom";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { DELETE_WORDS, type DeleteVerb } from "./delete-words";
import { DELETE_BOX } from "./focus-after-delete";

export type DeleteAsk = {
  /** What will be deleted, by name, as it reads after "You are about to delete". */
  what: string;
  /** What else goes with it, or what is kept. */
  note?: ReactNode;
  /** "remove" for a person taken off a list, a department or a sign-in. */
  verb?: DeleteVerb;
  /** The confirming button, when the plain "Delete" would hide something: "Delete forever". */
  confirmLabel?: string;
  pendingLabel?: string;
};

export function DeleteDialog({
  what,
  note,
  verb = "delete",
  confirmLabel,
  pendingLabel,
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}: DeleteAsk & {
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const askId = useId();
  const words = DELETE_WORDS[verb];

  // A layout effect, so the box is closed while still on the page: the browser
  // then puts the focus back where it was.
  useLayoutEffect(() => {
    const dialog = box.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    cancel.current?.focus();
    return () => dialog.close();
  }, []);

  // The box can sit inside a row, a grid or a toolbar with keys, presses and clipboard of its own.
  const keep = (e: SyntheticEvent) => e.stopPropagation();

  return (
    <dialog
      ref={box}
      {...{ [DELETE_BOX]: true }}
      aria-labelledby={headingId}
      aria-describedby={askId}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!busy) onCancel();
      }}
      // A second Escape can close the box by itself; keep the screen in step.
      onClose={(e) => {
        e.stopPropagation();
        const dialog = box.current;
        if (!dialog || dialog.open || !dialog.isConnected) return;
        if (busy) dialog.showModal();
        else onCancel();
      }}
      onKeyDown={keep}
      onClick={keep}
      onDoubleClick={keep}
      onContextMenu={keep}
      onMouseDown={keep}
      onMouseUp={keep}
      onPointerDown={keep}
      onPointerUp={keep}
      onCopy={keep}
      onCut={keep}
      onPaste={keep}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto whitespace-normal rounded-lg border border-edge bg-bg p-6 text-left font-normal normal-case tracking-normal text-text shadow-lg backdrop:bg-text/40"
    >
      <h2 id={headingId} className="font-heading text-[22px] font-semibold leading-snug text-text [overflow-wrap:anywhere]">
        {words.heading(what)}
      </h2>
      {note ? <div className="mt-2 text-[15px] leading-[1.55] text-muted">{note}</div> : null}
      <p id={askId} className="mt-3 text-[18px] leading-[1.5] text-text">
        {words.ask}
      </p>
      {error ? (
        <p role="alert" className="mt-3 text-[15px] text-primary-hover">
          {error}
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
        <SecondaryButton
          ref={cancel}
          type="button"
          busy={busy}
          onClick={onCancel}
        >
          {DELETE_WORDS.cancel}
        </SecondaryButton>
        <PrimaryButton type="button" busy={busy} onClick={onConfirm}>
          {busy ? (pendingLabel ?? words.pending) : (confirmLabel ?? words.confirm)}
        </PrimaryButton>
      </div>
    </dialog>
  );
}

/**
 * A delete started from a control of the screen's own: the control calls `askDelete`, and the screen draws
 * `deleteDialog`. `allowed` turns false when the screen may no longer delete (Rahat is writing, the page is
 * someone else's to edit): the box is dropped then, not kept for later, when what it named may have moved.
 */
export function useDeleteConfirm(allowed = true) {
  const [asked, setAsked] = useState<(DeleteAsk & { onConfirm: () => void }) | null>(null);
  const askDelete = useCallback((ask: DeleteAsk & { onConfirm: () => void }) => setAsked(ask), []);
  useEffect(() => {
    if (!allowed) setAsked(null);
  }, [allowed]);
  const deleteDialog = asked && allowed ? (
    <DeleteDialog
      {...asked}
      onConfirm={() => {
        // Closed first: while the box is open nothing behind it can take the focus.
        flushSync(() => setAsked(null));
        asked.onConfirm();
      }}
      onCancel={() => setAsked(null)}
    />
  ) : null;
  return { askDelete, deleteDialog };
}

const QUIET =
  "inline-flex items-center min-h-[44px] px-1 text-[15px] text-muted hover:text-primary-hover underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-primary-hover cursor-pointer rounded";

type ConfirmDeleteProps = DeleteAsk & {
  /** The first, quiet button's words: "Delete", "Remove". */
  label: ReactNode;
  /** Read by screen readers instead of `label`: "Remove Class IV". */
  ariaLabel?: string;
  /** The first button's look, when the quiet underlined text does not fit. */
  className?: string;
  /** The first button's hover words, for a button that shows only an icon. */
  title?: string;
  /** While it saves: the box stays open, then closes, or shows `error`. */
  pending?: boolean;
  error?: string | null;
  onCancel?: () => void;
  onConfirm: () => void;
};

export function ConfirmDelete({ label, ariaLabel, className = QUIET, title, pending, error, onConfirm, onCancel, ...ask }: ConfirmDeleteProps) {
  const [asking, setAsking] = useState(false);
  const wasPending = useRef(false);

  // Closed once the save is done; kept open to show why it was refused.
  useEffect(() => {
    if (wasPending.current && !pending && !error) setAsking(false);
    wasPending.current = Boolean(pending);
  }, [pending, error]);

  function confirm() {
    // No `pending` to follow: close first, then act.
    if (pending === undefined) flushSync(() => setAsking(false));
    onConfirm();
  }

  return (
    <>
      <button type="button" aria-label={ariaLabel} title={title} aria-haspopup="dialog" onClick={() => setAsking(true)} className={className}>
        {label}
      </button>
      {asking ? (
        <DeleteDialog
          {...ask}
          busy={pending}
          error={error}
          onConfirm={confirm}
          onCancel={() => {
            setAsking(false);
            onCancel?.();
          }}
        />
      ) : null}
    </>
  );
}
