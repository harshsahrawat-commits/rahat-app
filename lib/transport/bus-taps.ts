/**
 * The marshal's taps between her finger and Rahat's record (docs/transport.md,
 * "The marshal's page"). At a stop there is often no signal, so each tap is
 * kept on the phone first and leaves it only when Rahat has answered for it.
 * Closing the page or the phone in between loses nothing.
 *
 * What is kept is ids, times and what she typed herself; the children's names
 * and phones never are. It is kept for each person and school apart, so that
 * two marshals who share a phone never send each other's taps, and each request
 * says whose it is, because the phone sends the sign-in of whoever signed in last.
 */

import type { BusDay, KeptTap } from "./bus-day";

/** What Rahat answered for one tap: whether the phone can forget it, and why it was refused if it was. */
export type TapAnswer = { tap: string; done: boolean; answer: string };
export type RefusedTap = { tap: KeptTap; answer: string };
export type Kept = { taps: KeptTap[]; refused: RefusedTap[] };

export type TapStore = { read: () => Kept; write: (kept: Kept) => void };

/** As many taps as go in one request; the rest follow in the next. */
export const TAPS_AT_ONCE = 100;

const NOTHING: Kept = { taps: [], refused: [] };

/**
 * The phone's own storage for one person at one school. A phone that refuses
 * it (private browsing, no space left) keeps the taps for as long as the page
 * stays open.
 */
export function tapStore(school: string, user: string, storage: () => Pick<Storage, "getItem" | "setItem" | "removeItem">): TapStore {
  const key = `rahat-bus-taps ${school} ${user}`;
  let memory: Kept | null = null;
  return {
    read() {
      if (memory) return memory;
      try {
        const kept = JSON.parse(storage().getItem(key) ?? "null") as Partial<Kept> | null;
        return { taps: Array.isArray(kept?.taps) ? kept.taps : [], refused: Array.isArray(kept?.refused) ? kept.refused : [] };
      } catch {
        return NOTHING;
      }
    },
    write(kept) {
      try {
        if (kept.taps.length + kept.refused.length === 0) storage().removeItem(key);
        else storage().setItem(key, JSON.stringify(kept));
        memory = null;
      } catch {
        memory = kept;
      }
    },
  };
}

// Each change reads what is kept first, because a second page open on the same
// phone may have tapped or sent something since.

export function keepTap(store: TapStore, tap: KeptTap): void {
  const kept = store.read();
  store.write({ ...kept, taps: [...kept.taps, tap] });
}

/** Lets go of the taps Rahat answered for; one it refused is held apart, for the marshal to read. */
export function settleTaps(store: TapStore, answers: readonly TapAnswer[]): void {
  const by = new Map(answers.map((a) => [a.tap, a]));
  const kept = store.read();
  const refused = kept.taps.flatMap((tap) => {
    const answer = by.get(tap.id);
    return answer && !answer.done ? [{ tap, answer: answer.answer }] : [];
  });
  store.write({ taps: kept.taps.filter((t) => !by.has(t.id)), refused: [...kept.refused, ...refused] });
}

export function forgetRefused(store: TapStore, id: string): void {
  const kept = store.read();
  store.write({ ...kept, refused: kept.refused.filter((r) => r.tap.id !== id) });
}

export type Press = {
  /** On a clock that only goes forward (performance.now()): setting the phone's own clock must not stop the buttons. */
  at: number;
  /** The child it is for; none for a step of the whole journey. */
  who?: string;
  /** Where on the screen the finger was; none for a key. */
  point?: { x: number; y: number };
};
/** A second press this soon can be the same press, although another button stands under the finger by then. */
const SAME_PRESS_MS = 700;
/** As far as a finger moves between the two halves of a double tap; the next child's button is further away. */
const SAME_POINT_PX = 40;

export function isSamePress(before: Press, now: Press): boolean {
  if (now.at - before.at >= SAME_PRESS_MS) return false;
  // After Start or Set off the whole page has moved, so nothing on it was aimed at yet.
  if (before.who === undefined || before.who === now.who) return true;
  return before.point !== undefined && now.point !== undefined && Math.hypot(now.point.x - before.point.x, now.point.y - before.point.y) < SAME_POINT_PX;
}

/** A tap as it is sent: how many seconds ago it was, never the phone's own time, which may be wrong. */
export type SentTap = Omit<KeptTap, "madeAt"> & { ago: number };
/** `now` is the phone's clock as they leave it, by which Rahat sees that the clock was set since. */
export type SentTaps = { now: number; taps: SentTap[] };

export function toSend(taps: readonly KeptTap[], now: number): SentTaps {
  return { now, taps: taps.slice(0, TAPS_AT_ONCE).map(({ madeAt, ...tap }) => ({ ...tap, ago: Math.round((now - madeAt) / 1000) })) };
}

/** Slow answers move the two clocks apart by less than this; more is a clock that was set. */
const CLOCK_SET_S = 60;

/**
 * How many seconds ago a tap was. A phone often puts its clock right in the
 * moment the signal returns, between the tap and its sending, and the jump
 * would count as time gone by. Rahat knows the jump from how far its clock was
 * ahead of the phone's before the tap and is now, and takes it out, unless
 * the tap would then lie in the future or before that last answer: then the
 * clock was set before the tap.
 */
function secondsAgo(ago: number, heard: unknown, phoneNow: unknown, now: number): number {
  const { at, ahead } = (heard ?? {}) as Partial<Record<string, unknown>>;
  if (typeof at !== "number" || typeof ahead !== "number" || typeof phoneNow !== "number") return Math.max(0, ago);
  const jump = Math.round((ahead - (now - phoneNow)) / 1000);
  const without = ago - jump;
  if (Math.abs(jump) < CLOCK_SET_S || without < -CLOCK_SET_S || without > (now - at) / 1000 + CLOCK_SET_S) return Math.max(0, ago);
  return Math.max(0, without);
}

const TEXTS = ["id", "route", "trip", "day", "what", "who", "stop", "guardian", "person", "with", "note", "mark"] as const;

/**
 * The taps of a request as record_bus_taps() takes them, or null for
 * something else. Whether each one is true is the database's answer: here a
 * list is only kept to its size and to the fields a tap has.
 */
export function readTaps(body: unknown, now = Date.now()): Record<string, string | number>[] | null {
  const { taps, now: phoneNow } = (body ?? {}) as { taps?: unknown; now?: unknown };
  if (!Array.isArray(taps) || taps.length === 0 || taps.length > TAPS_AT_ONCE) return null;
  const read = taps.map((tap: unknown) => {
    if (typeof tap !== "object" || tap === null) return null;
    const { ago, heard, ...rest } = tap as Record<string, unknown>;
    if (typeof ago !== "number" || !Number.isFinite(ago)) return null;
    const texts = TEXTS.flatMap((k) => (rest[k] === undefined ? [] : [[k, rest[k]] as const]));
    if (texts.some(([, v]) => typeof v !== "string" || v.length > 500)) return null;
    const whole: Record<string, string | number> = { ...(Object.fromEntries(texts) as Record<string, string>), ago: secondsAgo(ago, heard, phoneNow, now) };
    return whole.id === undefined ? null : whole;
  });
  return read.includes(null) ? null : (read as Record<string, string | number>[]);
}

/** What the page knows of the signal after one try. `signed_out`: Rahat was reached, but the sign-in has ended. */
export type Signal = "ok" | "none" | "signed_out";
export type Round = {
  signal: Signal;
  /** The day as Rahat has it now; null when it saved the taps and could not read the day again. */
  day: BusDay | null;
  /** The taps Rahat took in this round. */
  saved: KeptTap[];
  /** More to send at once: over a hundred were waiting, or she tapped meanwhile. */
  more: boolean;
};

/** Whose page asks. The browser sends the sign-in of whoever signed in last on the phone, who may be another marshal by now. */
export const ACCOUNT_HEADER = "x-rahat-account";

/** No answer by then is no signal. The taps stay, and one that did arrive is saved once, because it carries its own id. */
const ANSWER_BY_MS = 20_000;

/** One try to reach Rahat: sends what is waiting and reads the day, or only reads it when nothing is. */
export async function oneRound(store: TapStore, address: string, user: string, ask: typeof fetch = fetch, now: () => number = Date.now): Promise<Round> {
  const nothing = { day: null, saved: [], more: false };
  const sending = store.read().taps.slice(0, TAPS_AT_ONCE);
  let body: { answers?: TapAnswer[]; day: BusDay | null };
  try {
    const headers = { [ACCOUNT_HEADER]: user };
    const post = { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(toSend(sending, now())) };
    const res = await ask(address, { cache: "no-store", signal: AbortSignal.timeout(ANSWER_BY_MS), headers, ...(sending.length > 0 ? post : {}) });
    if (res.status === 401) return { ...nothing, signal: "signed_out" };
    if (!res.ok) return { ...nothing, signal: "none" };
    body = await res.json();
  } catch {
    return { ...nothing, signal: "none" };
  }
  const answers = body.answers ?? [];
  settleTaps(store, answers);
  const done = new Set(answers.filter((a) => a.done).map((a) => a.tap));
  return { signal: "ok", day: body.day, saved: sending.filter((t) => done.has(t.id)), more: store.read().taps.length > 0 && (sending.length === 0 || answers.length > 0) };
}
