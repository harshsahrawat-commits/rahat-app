/**
 * "Let Rahat work while I'm gone" on My details (the Rahat bar, step 18a;
 * migration 20261105200000). The switch is one per person and school, off
 * by default. While it is on, Rahat's clock runs the person's scheduled
 * tasks at their times, as them, even when Rahat is not open
 * (app/api/clock/tasks, lib/agent/away.ts).
 *
 * The database decides everything here (rahat_away_state, rahat_set_away):
 * it turns on only from a device that is a live remembered sign-in of a
 * member of the school's staff, and goes off by itself with their last one.
 * This file reads that answer under the person's own sign-in and holds the
 * section's words.
 */

import { readData } from "@/lib/supabase/read-guard";
import { markerRemembered } from "./away-sign-in";
import { whenInSentence } from "./cards";
import type { ServerSupabase } from "./tools/context";

export const AWAY_SWITCH_COPY = {
  heading: "Let Rahat work while I'm gone",
  hint: "Rahat runs your scheduled tasks at their times, even when Rahat isn't open. It works as you and sees only what you can see. It keeps your school's quiet hours, and anything that needs your yes waits for you.",
  on: (since: string) => `On since ${since}.`,
  off: "Off. Your scheduled tasks run when you next open Rahat.",
  turnOn: "Turn on",
  turnOff: "Turn off",
  needsDevice: 'To turn this on, sign in on this device with "Remember this device" ticked.',
  endsItself: 'It turns itself off when you sign out of every device where you ticked "Remember this device".',
  tasks: "Your scheduled tasks",
  failed: "That didn't save. Please try again.",
  notStaff: "Only the school's staff can let Rahat work while they're gone.",
} as const;

export type AwaySwitch = {
  /** On while the switch is on and a remembered sign-in of the person is live. */
  on: boolean;
  onSince: string | null;
  /** Whether this device is one of their live remembered sign-ins, as Supabase Auth's session says. */
  thisDevice: boolean;
};

/**
 * The person's switch at one school, under their own sign-in; null when they
 * are not on its staff (the function answers no row). A failed read throws.
 */
export async function readAwaySwitch(db: ServerSupabase, schoolId: string): Promise<AwaySwitch | null> {
  const row = (readData(await db.rpc("rahat_away_state", { s: schoolId })) ?? [])[0];
  if (!row) return null;
  return { on: row.on_since !== null, onSince: row.on_since, thisDevice: row.this_device };
}

/**
 * Whether the switch may be offered here: this device is a live remembered
 * sign-in, or its marker says it was remembered and the visit has not yet
 * recorded it (turning on records it first, app/actions/away.ts). The
 * database still refuses a device it does not know.
 */
export function mayTurnOn(sw: AwaySwitch, marker: string | undefined, now: Date): boolean {
  return sw.thisDevice || markerRemembered(marker, now);
}

/** The switch's line: "On since today at 9:10 am." or "Off. …". */
export function awayStatus(sw: AwaySwitch, now: Date): string {
  if (!sw.on || !sw.onSince) return AWAY_SWITCH_COPY.off;
  return AWAY_SWITCH_COPY.on(whenInSentence(sw.onSince, now));
}
