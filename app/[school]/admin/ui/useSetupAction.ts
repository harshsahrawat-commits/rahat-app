"use client";

/**
 * Runs a School set-up server action from a form: keeps its pending state,
 * the error to show, and a quiet confirmation, the way the staff forms do
 * (controlled fields plus useTransition; see NewClassForm.tsx). The action
 * revalidates the school's pages itself, so the page redraws with the change.
 */

import { useState, useTransition } from "react";
import type { SetupResult } from "@/lib/school/setup-result";

export function useSetupAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  function run<R extends SetupResult>(
    action: () => Promise<R>,
    options: {
      /** A quiet confirmation, fixed or built from what the action returned. */
      doneMessage?: string | ((result: Extract<R, { ok: true }>) => string);
      /** An action that answers with more than ok (a count, a list) is typed by its own result. */
      onDone?: (result: Extract<R, { ok: true }>) => void;
    } = {},
  ) {
    startTransition(async () => {
      setError(null);
      setDone(null);
      const result = await action();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const done = result as Extract<R, { ok: true }>;
      const message = typeof options.doneMessage === "function" ? options.doneMessage(done) : options.doneMessage;
      if (message) setDone(message);
      options.onDone?.(done);
    });
  }

  return { pending, error, done, run, setError };
}
