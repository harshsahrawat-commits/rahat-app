"use client";

import { useId, useState, type ReactNode } from "react";

/**
 * The buttons under one book or one late fee on a person's card, on Library:
 * Return acts at once, and Renew, More, Waive and Paid each open one step below
 * the row, one at a time, so the buttons stay where they are when a step opens.
 */
export function BookSteps({ children, steps }: { children?: ReactNode; steps: { word: string; label: string; step: ReactNode }[] }) {
  const id = useId();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-start gap-2">
        {children}
        {steps.map((s, i) => (
          <button
            key={s.word}
            type="button"
            aria-label={s.label}
            aria-expanded={open === i}
            aria-controls={`${id}-${i}`}
            onClick={() => setOpen(open === i ? null : i)}
            className={`inline-flex min-h-[44px] items-center rounded-md border px-5 py-3 text-[15px] font-medium text-text ${open === i ? "border-text bg-surface" : "border-edge bg-bg hover:border-muted"}`}
          >
            {s.word}
          </button>
        ))}
      </div>
      {steps.map((s, i) => (
        <div key={s.word} id={`${id}-${i}`} hidden={open !== i} className="mt-4">
          {s.step}
        </div>
      ))}
    </div>
  );
}
