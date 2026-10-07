"use client";

/**
 * Buttons for the admin's School set-up pages, and the two-step "Remove" that
 * every destructive action uses: first a quiet text button, then a sentence
 * that says exactly what goes, with Cancel beside the real button (the staff
 * pattern of components/app/ArchiveClassButton.tsx). Nothing is removed on the
 * first press.
 *
 * KEEPING THE KEYBOARD'S PLACE. A button that is disabled while it has focus
 * sends the focus to the top of the page, and setting up a school takes a
 * hundred saves. So a busy button is marked aria-disabled and ignores presses
 * instead, and it keeps the focus. The two-step Remove moves the focus to
 * Cancel when it asks, and back to the first button when it is cancelled.
 */

import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";

const BASE =
  "inline-flex items-center justify-center font-medium rounded-md transition-colors duration-150 cursor-pointer min-h-[44px] px-4 py-2 text-[15px] text-center leading-snug aria-disabled:opacity-70 aria-disabled:cursor-not-allowed disabled:opacity-60 disabled:cursor-not-allowed";

type ButtonProps = ComponentProps<"button"> & {
  /** Saving: the button ignores presses and says so, but keeps its focus. */
  busy?: boolean;
};

function guard(busy: boolean | undefined, onClick: ButtonProps["onClick"]): ButtonProps["onClick"] {
  return (e) => {
    if (busy) {
      e.preventDefault();
      return;
    }
    onClick?.(e);
  };
}

export function PrimaryButton({ busy, onClick, className = "", ...rest }: ButtonProps) {
  return (
    <button
      aria-disabled={busy || undefined}
      onClick={guard(busy, onClick)}
      className={`${BASE} bg-primary text-on-primary hover:bg-primary-hover ${className}`}
      {...rest}
    />
  );
}

export function SecondaryButton({ busy, onClick, className = "", ...rest }: ButtonProps) {
  return (
    <button
      aria-disabled={busy || undefined}
      onClick={guard(busy, onClick)}
      className={`${BASE} bg-bg text-text border border-edge hover:border-muted ${className}`}
      {...rest}
    />
  );
}

/** A quiet, underlined text button: Edit, Rename, Cancel. */
export function TextButton({ busy, onClick, className = "", ...rest }: ButtonProps) {
  return (
    <button
      aria-disabled={busy || undefined}
      onClick={guard(busy, onClick)}
      className={`inline-flex items-center min-h-[44px] px-1 text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted cursor-pointer aria-disabled:opacity-70 rounded ${className}`}
      {...rest}
    />
  );
}

type ConfirmRemoveProps = {
  /** The first, quiet button's words: "Remove". */
  label: string;
  /** Read by screen readers instead of `label`: "Remove Class IV". */
  ariaLabel: string;
  /** What will go, said plainly before anything is removed. */
  question: ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  cancelLabel: string;
  pending: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel?: () => void;
};

export function ConfirmRemove({
  label,
  ariaLabel,
  question,
  confirmLabel,
  pendingLabel,
  cancelLabel,
  pending,
  error,
  onConfirm,
  onCancel,
}: ConfirmRemoveProps) {
  const [asking, setAsking] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  const questionId = useId();

  useEffect(() => {
    if (asking) cancelRef.current?.focus();
    else if (wasAsking.current) openerRef.current?.focus();
    wasAsking.current = asking;
  }, [asking]);

  function cancel() {
    if (pending) return;
    setAsking(false);
    onCancel?.();
  }

  if (!asking) {
    return (
      <button
        ref={openerRef}
        type="button"
        aria-label={ariaLabel}
        onClick={() => setAsking(true)}
        className="inline-flex items-center min-h-[44px] px-1 text-[15px] text-muted hover:text-primary-hover underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-primary-hover cursor-pointer rounded"
      >
        {label}
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-labelledby={questionId}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
      }}
      className="flex flex-col gap-3 rounded-md border border-edge bg-bg p-3 sm:p-4"
    >
      <p id={questionId} className="text-[15px] leading-[1.5] text-text">
        {question}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <SecondaryButton ref={cancelRef} type="button" busy={pending} onClick={cancel}>
          {cancelLabel}
        </SecondaryButton>
        <PrimaryButton type="button" busy={pending} onClick={onConfirm}>
          {pending ? pendingLabel : confirmLabel}
        </PrimaryButton>
      </div>
      {error ? (
        <p role="alert" className="text-[15px] text-primary-hover">
          {error}
        </p>
      ) : null}
    </div>
  );
}
