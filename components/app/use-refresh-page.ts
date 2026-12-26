"use client";

/**
 * Reads the page's server part again after something Rahat did (a card
 * proposed, approved, declined or undone), so "Waiting for you", the bell
 * and "What Rahat did for you" show it as it is now (#568).
 *
 * The read runs in a transition and is nudged while that transition is
 * still waiting, because in Next.js 15.5 a long page such as the home page
 * can miss the signal that the redrawn page has arrived, and then shows it
 * only at the next change on the page: each tap would show the page as it
 * was before that tap (#252). Remove the nudge with the move to Next.js 16
 * (#252), and this becomes router.refresh() again.
 */

import { useRouter } from "next/navigation";
import { useCallback, useTransition } from "react";
import { useRedrawNudge } from "@/app/[school]/admin/ui/useRedrawNudge";

export function useRefreshPage(): () => void {
  return useRefreshing()[1];
}

/** The same, with whether the page is being read again now. */
export function useRefreshing(): [reading: boolean, refresh: () => void] {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // The tap has already answered when the page is read again.
  useRedrawNudge(pending, true);
  return [pending, useCallback(() => startTransition(() => router.refresh()), [router])];
}
