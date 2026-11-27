"use client";

/**
 * Runs one of the case file's server actions from a form or a button
 * (app/actions/case-file.ts, and case-reading.ts with its own fields): keeps
 * whether it is still running, the refusal to show with the field it is
 * about, and a quiet word once it is done. A request that never comes back
 * (a dropped connection, a long reading out of time) is said beside the
 * button too, never left to the app's error page. The
 * action refreshes the case's pages itself, so the page redraws with the
 * change; the nudge is the one every such save uses while Next.js 15.5 can
 * leave that redraw stuck (useRedrawNudge, #252).
 */

import { useState, useTransition } from "react";
import type { CaseField } from "@/app/actions/case-file";
import { useRedrawNudge } from "@/app/[school]/admin/ui/useRedrawNudge";

export type CaseRefusal<F extends string = CaseField> = { message: string; field?: F };

/** When an action's request never came back: it may or may not have been saved, so the member looks before trying again. */
export const NO_ANSWER = "Rahat didn't answer. Reload the page to see whether that was kept, then try again.";

/** What every action on a case answers: its value, or a refusal in words beside the field it is about. */
type Answered<T, F extends string> = { ok: true; value: T } | { ok: false; error: string; field?: F };

export function useCaseAction<F extends string = CaseField>() {
  const [pending, startTransition] = useTransition();
  const [refusal, setRefusal] = useState<CaseRefusal<F> | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // The action has answered; the page may still be waiting to redraw.
  const [answered, setAnswered] = useState(false);
  useRedrawNudge(pending, answered);

  function run<T>(action: () => Promise<Answered<T, F>>, options: { doneMessage?: string | ((value: T) => string); onDone?: (value: T) => void } = {}) {
    setAnswered(false);
    startTransition(async () => {
      setRefusal(null);
      setDone(null);
      let result: Answered<T, F>;
      try {
        result = await action();
      } catch {
        // The request itself failed (the connection dropped, or a long reading ran out of time): said beside the button, never as the app's error page.
        setAnswered(true);
        setRefusal({ message: NO_ANSWER });
        return;
      }
      setAnswered(true);
      if (!result.ok) {
        setRefusal({ message: result.error, field: result.field });
        return;
      }
      // A done message may depend on what the action answered (how many findings were left out, say).
      const doneMessage = typeof options.doneMessage === "function" ? options.doneMessage(result.value) : options.doneMessage;
      if (doneMessage) setDone(doneMessage);
      options.onDone?.(result.value);
    });
  }

  /**
   * The refusal's words for one field, or null; `rest` is a refusal about no
   * field in particular, for a form that shows each field's own; `any` is
   * whatever was refused, for a button with no fields beside it.
   */
  const at = (field: F) => (refusal?.field === field ? refusal.message : null);
  const rest = refusal && !refusal.field ? refusal.message : null;
  const any = refusal?.message ?? null;

  function clear() {
    setRefusal(null);
    setDone(null);
  }

  return { pending, refusal, at, rest, any, done, run, clear };
}
