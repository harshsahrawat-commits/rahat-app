"use client";

/**
 * Runs a School set-up server action from a form: keeps its pending state,
 * the error to show, and a quiet confirmation (controlled fields plus
 * useTransition). The action revalidates the school's pages itself, so the
 * page redraws with the change.
 *
 * That redraw can get stuck in Next.js 15.5 (#252, vercel/next.js#98303), so
 * once a save has answered and the page still hasn't redrawn, the hook nudges
 * it (useRedrawNudge). Remove the nudge with the move to Next.js 16 (#252).
 */

import { useState, useTransition } from "react";
import type { SetupResult } from "@/lib/school/setup-result";
import { useRedrawNudge } from "./useRedrawNudge";

/** When a save's request never came back (a dropped connection, a long reading out of time): it may or may not have been kept, so the admin looks before trying again. */
export const NO_ANSWER = "Rahat didn't answer. Reload the page to see whether that was kept, then try again.";

export function useSetupAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // The save has answered; the page may still be waiting to redraw.
  const [answered, setAnswered] = useState(false);
  useRedrawNudge(pending, answered);

  function run<R extends SetupResult>(
    action: () => Promise<R>,
    options: {
      /** A quiet confirmation, fixed or built from what the action returned. */
      doneMessage?: string | ((result: Extract<R, { ok: true }>) => string);
      /** An action that answers with more than ok (a count, a list) is typed by its own result. */
      onDone?: (result: Extract<R, { ok: true }>) => void;
    } = {},
  ) {
    setAnswered(false);
    startTransition(async () => {
      setError(null);
      setDone(null);
      let result: R;
      try {
        result = await action();
      } catch {
        // The request itself failed: said beside the button, never as the app's error page (#1016).
        setAnswered(true);
        setError(NO_ANSWER);
        return;
      }
      setAnswered(true);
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
