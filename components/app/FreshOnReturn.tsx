"use client";

/**
 * Reads the page again when the person comes back to it, for a page a phone
 * keeps open from one day to the next: Kavita (marshal of Bus 4) who opens her
 * phone at 6:30 must not work from yesterday's children.
 *
 * It first asks for one small file, because with no signal Next.js turns a
 * read that fails into a full page load, and she would lose the list in her
 * hand for the browser's own "no internet" page. The list stays then, while
 * the phone keeps trying: at a bus stop the signal comes back weak at first,
 * and the phone tells the page once at most. On a later day `old` says whose
 * day it is from the moment she is back, before anything has answered, because
 * a weak signal can keep the phone waiting far longer than she takes to read
 * the first name.
 */

import { useEffect, useState } from "react";
import { todayInIndia } from "@/lib/attendance/register";
import { useRefreshing } from "./use-refresh-page";

/** Coming back within this is the same look at the page. */
const SAME_LOOK_MS = 30_000;
/** How often a page of a day gone by tries again. */
const TRY_AGAIN_MS = 15_000;
/** No answer by then is no signal. */
const ANSWER_BY_MS = 8_000;

async function reachesRahat(): Promise<boolean> {
  try {
    return (await fetch("/icon-192.png", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(ANSWER_BY_MS) })).ok;
  } catch {
    return false;
  }
}

export default function FreshOnReturn({ day, old }: { /** The day the page shows. */ day: string; /** What to say while it is a day gone by, until the list has been read again. */ old: string }) {
  const [reading, refresh] = useRefreshing();
  const [stale, setStale] = useState(false);
  // The line stays until the list has been read again, not only until the signal is back.
  useEffect(() => {
    if (!reading) setStale(false);
  }, [reading]);
  useEffect(() => {
    let read = Date.now();
    let live = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    const seen = async () => {
      const gone = todayInIndia() !== day;
      if (document.visibilityState !== "visible" || (!gone && Date.now() - read < SAME_LOOK_MS)) return;
      clearTimeout(again);
      if (gone) setStale(true);
      const reached = await reachesRahat();
      if (!live) return;
      clearTimeout(again);
      if (!reached) {
        if (gone) again = setTimeout(onSeen, TRY_AGAIN_MS);
        return;
      }
      read = Date.now();
      refresh();
    };
    const onSeen = () => void seen();
    document.addEventListener("visibilitychange", onSeen);
    window.addEventListener("online", onSeen);
    return () => {
      live = false;
      clearTimeout(again);
      document.removeEventListener("visibilitychange", onSeen);
      window.removeEventListener("online", onSeen);
    };
  }, [day, refresh]);
  return (
    <div role="alert">{stale ? <p className="mb-4 rounded-md border border-error px-4 py-3 text-[16px] text-error">{old}</p> : null}</div>
  );
}
