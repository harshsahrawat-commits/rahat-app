"use client";

/**
 * The bus's day in the marshal's hand (docs/transport.md, "The marshal's
 * page"): the list as Rahat last gave it, with her own taps on top until Rahat
 * has answered for each. A tap shows at once, is kept on the phone, and goes
 * as soon as there is a signal (lib/transport/bus-taps.ts). The driver's page
 * follows who is on board the same way, without a tap.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRefreshPage } from "@/components/app/use-refresh-page";
import { todayInIndia } from "@/lib/attendance/register";
import { withSaved, withTaps, type BusDay, type KeptTap } from "@/lib/transport/bus-day";
import { forgetRefused, isSamePress, keepTap, oneRound, tapStore, type Kept, type Press, type Signal } from "@/lib/transport/bus-taps";

/** How often the phone tries again while taps wait on it or the last try did not get through. */
const TRY_AGAIN_MS = 15_000;
/** How often it reads the list all the same: the driver follows the marshal, and a family may say "Not riding". */
const READ_AGAIN_MS = 60_000;

export type NewTap = Omit<KeptTap, "id" | "day" | "madeAt" | "heard">;

/** `follow`: read the day again and again. Without it Rahat is only asked while taps wait on the phone. */
export function useBusDay(first: BusDay, school: string, user: string, follow = true) {
  const store = useMemo(() => tapStore(school, user, () => window.localStorage), [school, user]);
  // `ahead`: how far Rahat's clock is ahead of the phone's, known once Rahat has answered the page itself.
  const [list, setList] = useState({ day: first, ahead: 0 });
  const [kept, setKept] = useState<Kept>({ taps: [], refused: [] });
  const [signal, setSignal] = useState<Signal>("ok");
  /** The list is of a day gone by: nothing may be tapped on it. */
  const [over, setOver] = useState(false);
  const refreshPage = useRefreshPage();

  const newest = useRef(list);
  const show = useCallback((day: BusDay, ahead: number) => {
    newest.current = { day, ahead };
    setList(newest.current);
  }, []);
  const isOver = useCallback(() => todayInIndia(new Date(Date.now() + newest.current.ahead)) !== newest.current.day.day, []);

  const live = useRef(true);
  const busy = useRef(false);
  const again = useRef(false);
  // performance.now(), here and for a press: it goes on evenly when the phone's own clock is set.
  const last = useRef<{ at: number; signal: Signal }>({ at: -Infinity, signal: "ok" });
  const heard = useRef<KeptTap["heard"]>(undefined);
  const sync = useCallback(async () => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      let more = true;
      while (more && live.current) {
        again.current = false;
        const round = await oneRound(store, `/api/your-bus/${school}`, user);
        last.current = { at: performance.now(), signal: round.signal };
        if (round.day) heard.current = { at: round.day.readAt, ahead: round.day.readAt - Date.now() };
        // The list changes in the same moment as the taps leave the phone, so no child is ever shown without either.
        const { day, ahead } = newest.current;
        if (round.day && round.day.day !== day.day) refreshPage();
        else if (round.day) show(round.day, round.day.readAt - Date.now());
        else if (round.saved.length > 0) show(withSaved(day, round.saved, ahead), ahead);
        setKept(store.read());
        setSignal(round.signal);
        setOver(isOver());
        more = round.signal === "ok" && (round.more || again.current);
      }
    } finally {
      busy.current = false;
    }
  }, [store, school, user, show, isOver, refreshPage]);

  // The page itself was read again, for example when she came back to it.
  useEffect(() => {
    if (first.readAt > newest.current.day.readAt) show(first, newest.current.ahead);
  }, [first, show]);

  useEffect(() => {
    live.current = true;
    const tryNow = () => {
      if (document.visibilityState === "visible" && (follow || store.read().taps.length > 0)) void sync();
    };
    const tick = () => {
      setOver(isOver());
      if (store.read().taps.length > 0 || last.current.signal !== "ok" || performance.now() - last.current.at >= READ_AGAIN_MS) tryNow();
    };
    // Another page of Rahat open on the same phone tapped, or sent, something.
    const onStorage = () => setKept(store.read());
    setKept(store.read());
    tryNow();
    const timer = setInterval(tick, TRY_AGAIN_MS);
    window.addEventListener("online", tryNow);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", tryNow);
    return () => {
      live.current = false;
      clearInterval(timer);
      window.removeEventListener("online", tryNow);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", tryNow);
    };
  }, [store, sync, isOver, follow]);

  const finger = useRef<Press["point"]>(undefined);
  useEffect(() => {
    // Before the button's own handler runs; a key pressed on a button is a click with no detail.
    const onClick = (e: MouseEvent) => (finger.current = e.detail === 0 ? undefined : { x: e.clientX, y: e.clientY });
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  const pressed = useRef<Press>({ at: -Infinity });
  /** Keeps these taps, made in one press, and sends them. False when the press was not taken. */
  const tap = useCallback(
    (...taps: NewTap[]): boolean => {
      const press: Press = { at: performance.now(), who: taps.length === 1 ? taps[0]!.who : undefined, point: finger.current };
      if (isSamePress(pressed.current, press)) return false;
      if (isOver()) {
        setOver(true);
        void sync();
        return false;
      }
      pressed.current = press;
      const madeAt = Date.now();
      for (const one of taps) keepTap(store, { ...one, id: crypto.randomUUID(), day: newest.current.day.day, madeAt, heard: heard.current });
      setKept(store.read());
      void sync();
      return true;
    },
    [store, sync, isOver],
  );

  /** She has read why Rahat refused these taps. */
  const readRefused = useCallback(
    (ids: readonly string[]) => {
      for (const id of ids) forgetRefused(store, id);
      setKept(store.read());
    },
    [store],
  );

  const day = useMemo(() => withTaps(list.day, kept.taps, list.ahead), [list, kept.taps]);
  return { day, waiting: kept.taps.length, refused: kept.refused, signal, over, tap, readRefused };
}

export type OnTheBus = ReturnType<typeof useBusDay>;
