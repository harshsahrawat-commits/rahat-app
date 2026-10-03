"use client";

/**
 * A checkbox drawn as a box with its label inside, as the Sections of a
 * teaching group are chosen (teaching/GroupsManager.tsx): a ticked box is
 * filled dark, so the choice reads without colour. 44 px tall for a thumb.
 * The real checkbox stays in the page for keyboards and screen readers.
 */

import type { ReactNode } from "react";

export default function CheckChip({
  checked,
  onChange,
  disabled = false,
  readOnly = false,
  children,
}: {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  /** While a form is saving: the box keeps its state and ignores presses. */
  readOnly?: boolean;
  children: ReactNode;
}) {
  return (
    <label
      className={`inline-flex min-h-[44px] items-center gap-2 rounded-md border px-3 py-2 text-[15px] transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary has-[:focus-visible]:outline-offset-2 ${
        checked
          ? "cursor-pointer border-text bg-text text-bg"
          : disabled
            ? "cursor-not-allowed border-muted/40 bg-bg text-muted"
            : "cursor-pointer border-muted/75 bg-bg text-text hover:border-muted"
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={() => {
          if (!readOnly) onChange();
        }}
        className="h-4 w-4 accent-primary"
      />
      {children}
    </label>
  );
}
