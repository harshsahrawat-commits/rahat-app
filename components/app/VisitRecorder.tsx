"use client";

/**
 * Habits' recorder (capability 4, docs/habits-plan.md): tells Rahat which
 * screen a member of staff opened, once it is on their screen. Drawn once in
 * the school layout (app/[school]/layout.tsx), so every staff page has it and
 * it follows the person from page to page.
 *
 * It runs after the page is shown, never while Next.js renders a page in
 * advance: a prefetched page is not mounted, so nothing here runs for it
 * (Next.js's prefetching guide, "Triggering unwanted side effects during
 * prefetching", which recommends this client pattern; read through Context7
 * on 31 October 2026).
 *
 * What it sends is the screen's address pattern and the one record it is
 * about (lib/habits/screens.ts), and the pattern of the screen before it in
 * this tab. Never the address, what is on the page, anything typed, the
 * mouse, scrolling or how long the page stayed open. Best effort: it never
 * waits for the answer or shows it, so a failed write never touches the page.
 */

import { useEffect, useRef } from "react";
import { useParams, usePathname } from "next/navigation";
import { visitFor } from "@/lib/habits/screens";

// The screen before this one, kept for the tab only, so the first page after
// a full reload (the Students page's plain links, #252) still knows where the
// person came from. Never kept across tabs or after the tab closes.
const LAST_SCREEN_KEY = "rahat.habits.lastScreen";

export default function VisitRecorder({ schoolId }: { schoolId: string }) {
  const pathname = usePathname();
  const params = useParams();
  const sent = useRef<string | null>(null);

  useEffect(() => {
    // One report per address: a re-render of the same page is not a visit.
    if (!pathname || sent.current === pathname) return;
    sent.current = pathname;

    const visit = visitFor(pathname, (params ?? {}) as Record<string, string | string[] | undefined>);
    if (!visit) return;

    const fromScreen = readLastScreen(schoolId);
    writeLastScreen(schoolId, visit.screen);

    void fetch("/api/habits/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      // The person may leave the page at once; the visit still counts.
      keepalive: true,
      body: JSON.stringify({
        schoolId,
        screen: visit.screen,
        subjectKind: visit.subjectKind,
        subjectId: visit.subjectId,
        fromScreen,
      }),
    }).catch(() => {
      // Best effort: a lost visit is one fewer data point, never an error.
    });
  }, [pathname, params, schoolId]);

  return null;
}

/** The screen before this one in this tab, at this school, or null. */
function readLastScreen(schoolId: string): string | null {
  try {
    const raw = window.sessionStorage.getItem(LAST_SCREEN_KEY);
    if (!raw) return null;
    const last = JSON.parse(raw) as { schoolId?: unknown; screen?: unknown };
    return last.schoolId === schoolId && typeof last.screen === "string" ? last.screen : null;
  } catch {
    return null;
  }
}

function writeLastScreen(schoolId: string, screen: string) {
  try {
    window.sessionStorage.setItem(LAST_SCREEN_KEY, JSON.stringify({ schoolId, screen }));
  } catch {
    // Storage switched off: the next visit simply has no "came from".
  }
}
