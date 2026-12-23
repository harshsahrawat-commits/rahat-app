"use client";

// A read of the child's page that is read again after a change. On a slow line
// two reads can answer out of order, so an older answer never replaces a newer
// one (#1758, #1768), and what was saved shows at once, over any answer to a
// read asked before the save (#1767).

import { useCallback, useEffect, useRef, useState } from "react";
import type { Loaded } from "./parent-view";

export function useReadAgain<V>(read: () => Promise<Loaded<V>>) {
  const [result, setResult] = useState<Loaded<V> | null>(null);
  // Reads are numbered: the last one asked for, and the one on screen.
  const newest = useRef(0);
  const shown = useRef(0);
  const saves = useRef<{ after: number; apply: (value: V) => V }[]>([]);

  /** A read's answer goes on screen only if it is newer than what is there; a later read may still fail. */
  const show = useCallback((turn: number, next: Loaded<V>) => {
    if (turn <= shown.current) return;
    shown.current = turn;
    // Read before a save: the save goes on top.
    setResult(next.ok ? { ...next, value: saves.current.filter((s) => s.after >= turn).reduce((value, s) => s.apply(value), next.value) } : next);
  }, []);

  useEffect(() => {
    const turn = ++newest.current;
    setResult(null);
    saves.current = [];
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

  /** Puts what was just saved on screen, without waiting for a read. */
  const saved = useCallback((apply: (value: V) => V) => {
    saves.current.push({ after: newest.current, apply });
    setResult((now) => (now?.ok ? { ...now, value: apply(now.value) } : now));
  }, []);

  return [result, readAgain, saved] as const;
}
