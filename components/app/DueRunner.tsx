"use client";

/**
 * Runs the member of staff's due scheduled tasks now that they are in Rahat
 * (the Rahat bar, step 16b; docs/rahat-bar.md, decision 5, "prepare on
 * arrival"): once the page is on their screen, it asks POST /api/rahat/due
 * once, and when a task ran, reads the page again so its answer shows under
 * "For your information", tagged "From Rahat". The same call prepares the
 * replies that wait for the person (capability 3, R12); when one was
 * prepared, the page is read again too, so "Rahat prepared a reply" shows
 * on its conversation.
 *
 * Drawn once in the school layout (app/[school]/layout.tsx), beside the
 * habits' recorder, so it runs once per visit to a page that loads in full,
 * not on every move inside the app. Like the recorder, it runs only after
 * the page is shown, never for a page Next.js prepares in advance. Best
 * effort: nothing on the page waits for it, and a failed ask is silent,
 * because the task stays due and runs on the next visit.
 */

import { useEffect, useRef } from "react";
import { useRefreshPage } from "./use-refresh-page";

export default function DueRunner({ school }: { school: string }) {
  const refresh = useRefreshPage();
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void fetch("/api/rahat/due", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ school }),
    })
      .then((res) => (res.ok ? (res.json() as Promise<{ ok?: unknown; ran?: unknown; prepared?: unknown }>) : null))
      .then((answer) => {
        const made = (n: unknown) => typeof n === "number" && n > 0;
        if (answer?.ok === true && (made(answer.ran) || made(answer.prepared))) refresh();
      })
      .catch(() => {
        // Best effort: the task stays due, so the next visit runs it.
      });
  }, [school, refresh]);

  return null;
}
