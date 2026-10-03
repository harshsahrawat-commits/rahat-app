"use client";

import { useEffect, useRef } from "react";

/**
 * The one dialog on the parent surface.
 *
 * Never `window.confirm`: a browser dialog cannot say what a denial costs in
 * more than a line, cannot be styled to look like it came from the school, and
 * on a phone it is a system alert a parent taps through. The consequence here —
 * this family disappears from their view, and the parent must tell the
 * school's office themselves — deserves a screen the parent actually reads.
 *
 * Cancel holds the focus on open and Escape closes: the safe answer is the easy
 * one, which is the right bias when the other answer cannot be undone here.
 * While the answer is being saved both buttons are busy rather than disabled,
 * so the focus stays inside the dialog instead of falling to the page behind
 * it (issue #121); the flow puts the focus back on the button that opened it.
 */
export default function ConfirmDialog({
  heading,
  body,
  confirmLabel,
  cancelLabel,
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}: {
  heading: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-text/40 px-4 py-4"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy) {
          e.preventDefault();
          onCancel();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="parent-dialog-heading"
        aria-describedby="parent-dialog-body"
        className="w-full max-w-[480px] bg-bg border border-border rounded-md px-5 py-6 sm:px-6"
      >
        <h2
          id="parent-dialog-heading"
          className="font-heading font-semibold text-text text-[21px] sm:text-[23px] leading-[1.2] tracking-tight"
        >
          {heading}
        </h2>
        <p
          id="parent-dialog-body"
          className="mt-3 text-muted text-[16px] leading-[1.6]"
        >
          {body}
        </p>

        {error ? (
          <p role="alert" aria-live="polite" className="mt-4 text-[15px] text-primary-hover">
            {error}
          </p>
        ) : null}

        <div className="mt-7 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => {
              if (!busy) onCancel();
            }}
            aria-disabled={busy || undefined}
            className="inline-flex items-center justify-center bg-bg text-text border border-muted/75 font-medium rounded-md transition-colors duration-150 hover:border-muted aria-disabled:opacity-70 aria-disabled:cursor-not-allowed cursor-pointer min-h-[44px] px-5 text-[16px]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!busy) onConfirm();
            }}
            aria-disabled={busy || undefined}
            className="inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover aria-disabled:opacity-70 aria-disabled:cursor-not-allowed cursor-pointer min-h-[44px] px-5 text-[16px]"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
