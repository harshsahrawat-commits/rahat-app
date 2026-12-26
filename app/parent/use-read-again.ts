"use client";

// A read of the child's page that is read again after a change. On a slow line
// two reads can answer out of order, so an older answer never replaces a newer
// one (#1758, #1768). A save may answer with what now holds, which goes on
// screen as the newest read (#1767).

import { useCallback, useEffect, useRef, useState } from "react";
import type { Loaded } from "./parent-view";

export function useReadAgain<V>(read: () => Promise<Loaded<V>>) {
  const [result, setResult] = useState<Loaded<V> | null>(null);
  // Reads are numbered: the last one asked for, and the one on screen.
  const newest = useRef(0);
  const shown = useRef(0);

  /** A read's answer goes on screen only if it is newer than what is there; a later read may still fail. */
  const show = useCallback((turn: number, next: Loaded<V>) => {
    if (turn <= shown.current) return;
    shown.current = turn;
    setResult(next);
  }, []);

  useEffect(() => {
    const turn = ++newest.current;
    setResult(null);
    shown.current = turn - 1;
    void read().then((next) => show(turn, next));
    return () => {
      shown.current = ++newest.current;
    };
  }, [read, show]);

  /** Reads again after a change. A failed second read keeps what is on screen. */
  const readAgain = useCallback(async () => {
    const turn = ++newest.current;
    const next = await read();
    if (next.ok) show(turn, next);
  }, [read, show]);

  /** Puts on screen what a save answered with: newer than any read asked before it. */
  const put = useCallback((value: V) => show(++newest.current, { ok: true, value }), [show]);

  return [result, readAgain, put] as const;
}
