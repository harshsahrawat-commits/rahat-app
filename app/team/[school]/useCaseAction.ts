"use client";

/**
 * Runs one of the case file's server actions from a form or a button
 * (app/actions/case-file.ts): keeps whether it is still running, the refusal
 * to show with the field it is about, and a quiet word once it is done. The
 * action refreshes the case's pages itself, so the page redraws with the
 * change; the nudge is the one every such save uses while Next.js 15.5 can
 * leave that redraw stuck (useRedrawNudge, #252).
 */

import { useState, useTransition } from "react";
import type { CaseField, CaseResult } from "@/app/actions/case-file";
import { useRedrawNudge } from "@/app/[school]/admin/ui/useRedrawNudge";

export type CaseRefusal = { message: string; field?: CaseField };

export function useCaseAction() {
  const [pending, startTransition] = useTransition();
  const [refusal, setRefusal] = useState<CaseRefusal | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // The action has answered; the page may still be waiting to redraw.
  const [answered, setAnswered] = useState(false);
  useRedrawNudge(pending, answered);

  function run<T>(action: () => Promise<CaseResult<T>>, options: { doneMessage?: string; onDone?: (value: T) => void } = {}) {
    setAnswered(false);
    startTransition(async () => {
      setRefusal(null);
      setDone(null);
      const result = await action();
      setAnswered(true);
      if (!result.ok) {
        setRefusal({ message: result.error, field: result.field });
        return;
      }
      if (options.doneMessage) setDone(options.doneMessage);
      options.onDone?.(result.value);
    });
  }

  /**
   * The refusal's words for one field, or null; `rest` is a refusal about no
   * field in particular, for a form that shows each field's own; `any` is
   * whatever was refused, for a button with no fields beside it.
   */
  const at = (field: CaseField) => (refusal?.field === field ? refusal.message : null);
  const rest = refusal && !refusal.field ? refusal.message : null;
  const any = refusal?.message ?? null;

  function clear() {
    setRefusal(null);
    setDone(null);
  }

  return { pending, refusal, at, rest, any, done, run, clear };
}
