/**
 * The principal's switch for Rahat's messages to families (audit F-044,
 * Harsh's answer (a) of 5 December 2026; docs/memory.md, section 8): the
 * school's principal, or its admin, turns off everything Rahat tells a family
 * on its own (a plain step the school takes for a child, a plain fact about
 * attendance), so every note waits for its writer's tap and every attendance
 * line for the Class teacher's, and turns it back on.
 *
 * The database holds the rule (migration 20261222080000): who may press it
 * (switch_direct_sending()), what the tile shows and to whom
 * (direct_sending_now(), which answers no row to anyone but the principal and
 * the admin), and that a "Shouldn't have gone" press keeps it closed whatever
 * the switch says. These functions call it and put its answers into words;
 * they never work the rule out again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { dayWithWeekday } from "@/lib/school/dates";
import { todayInIndia } from "@/lib/attendance/register";
import { isAdminRole } from "@/lib/roles";

type Db = SupabaseClient<Database>;

/** The switch as the principal's and the admin's tile shows it. */
export type DirectSending = {
  /** Whether Rahat may tell families anything on its own right now. */
  open: boolean;
  /** Whether the principal or the admin left the switch on (on when nobody pressed it). */
  switchedOn: boolean;
  /** When the switch was last pressed, and by whom; null when nobody has pressed it. */
  switchedAt: string | null;
  switchedBy: string | null;
  /** When a "Shouldn't have gone" press stopped it, if one did: then it stays off, whatever the switch says (turning it back on is the owner's later call, docs/memory.md). */
  stoppedAt: string | null;
};

/**
 * The switch for the signed-in principal or admin, or null for anyone else
 * (the database answers them no row). A failed read throws, so the tile never
 * shows a switch Rahat could not read.
 */
export async function readDirectSending(db: Db, schoolId: string): Promise<DirectSending | null> {
  const rows = readData(await db.rpc("direct_sending_now", { p_school: schoolId })) ?? [];
  const row = rows[0];
  if (!row) return null;
  return {
    open: row.open,
    switchedOn: row.switched_on,
    switchedAt: row.switched_at,
    switchedBy: row.switched_by_name,
    stoppedAt: row.stopped_at,
  };
}

/** The tile on the principal's and the admin's Home: the switch, or that it could not be read. */
export type DirectSendingTile = { failed: false; state: DirectSending } | { failed: true };

/**
 * The tile for the principal or the admin, or null for anyone else. Only a
 * principal's or an admin's account is asked; the database then answers no
 * row to a principal who is in charge of only some Classes, so she gets no
 * tile. A failed read is said on the tile, and Home still opens.
 */
export async function readDirectSendingTile(actor: { role: string; supabase: Db; schoolId: string }): Promise<DirectSendingTile | null> {
  if (!isAdminRole(actor.role) && actor.role !== "principal") return null;
  try {
    const state = await readDirectSending(actor.supabase, actor.schoolId);
    return state ? { failed: false, state } : null;
  } catch (error) {
    console.error("[direct-sending] couldn't read the switch:", error);
    return { failed: true };
  }
}

/** Why the database refused a press, as a reason the caller words. */
export type DirectSendingRefusal = "not_yours" | "stopped" | "try_again";

const HINTS: Record<string, DirectSendingRefusal> = {
  direct_sending_not_yours: "not_yours",
  direct_sending_stopped: "stopped",
};

/** Turns Rahat's messages to families off (false) or back on (true); answers the switch as it now stands. */
export async function switchDirectSending(
  db: Db,
  schoolId: string,
  on: boolean,
): Promise<{ ok: true; value: boolean } | { ok: false; refusal: DirectSendingRefusal }> {
  const { data, error } = await db.rpc("switch_direct_sending", { p_school: schoolId, p_on: on });
  if (error) {
    const known = error.hint ? HINTS[error.hint] : undefined;
    if (known) return { ok: false, refusal: known };
    if (error.code === "42501") return { ok: false, refusal: "not_yours" };
    console.error("[direct-sending] switch failed:", error);
    return { ok: false, refusal: "try_again" };
  }
  return { ok: true, value: data === true };
}

/** The tile's and the switch's words (one or two words on every button). */
export const DIRECT_SENDING_WORDS = {
  label: "Rahat to families",
  on: "On",
  off: "Off",
  openLine: "Rahat tells families plain steps and attendance facts without asking a teacher.",
  offLine: "Every note waits for its writer, and every attendance line for the Class teacher.",
  stoppedLine: (day: string) => `Stopped on ${day}, when something Rahat sent was marked "Shouldn't have gone". It stays off.`,
  offSince: (day: string, who: string | null) => (who ? `Off since ${day}, by ${who}.` : `Off since ${day}.`),
  onSince: (day: string, who: string | null) => (who ? `On again since ${day}, by ${who}.` : `On again since ${day}.`),
  turnOff: "Turn off",
  turnOffAria: "Turn off Rahat's messages to families",
  turnOffQuestion:
    "Turn off Rahat's messages to families for the whole school? From now on every note waits for its writer's tap, and every attendance line for the Class teacher's. Families keep what they already read.",
  turnOn: "Turn on",
  turnOnAria: "Turn Rahat's messages to families back on",
  turnOnQuestion: "Turn Rahat's messages to families back on? Rahat will again tell families plain steps and attendance facts without asking a teacher.",
  keepOn: "Keep on",
  keepOff: "Keep off",
  saving: "Saving…",
  failed: "Couldn't read this switch. Reload the page to try again.",
  refused: {
    not_yours: "Only the principal or the school's admin can switch this.",
    stopped: "Something Rahat sent was marked \"Shouldn't have gone\", so this stays off.",
    try_again: "That didn't save. Try again.",
  },
} as const;

/** A moment as its day in India, "Monday 21 December 2026". */
function dayOf(iso: string): string {
  const d = todayInIndia(new Date(iso));
  return dayWithWeekday(d) ?? d;
}

/** The tile in words: the big On or Off, the line under it, who pressed it last, and which button it offers (none while a "Shouldn't have gone" stop holds). */
export function directSendingTileWords(state: DirectSending): {
  value: string;
  line: string;
  detail: string | null;
  button: "turn_off" | "turn_on" | null;
} {
  const W = DIRECT_SENDING_WORDS;
  if (state.stoppedAt) return { value: W.off, line: W.stoppedLine(dayOf(state.stoppedAt)), detail: null, button: null };
  const detail = state.switchedAt ? (state.switchedOn ? W.onSince : W.offSince)(dayOf(state.switchedAt), state.switchedBy) : null;
  if (state.open) return { value: W.on, line: W.openLine, detail, button: "turn_off" };
  return { value: W.off, line: W.offLine, detail, button: "turn_on" };
}
