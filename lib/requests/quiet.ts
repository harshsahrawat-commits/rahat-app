/**
 * Quiet hours and a request (docs/communication-plan.md, section 2, "Quiet
 * hours and the clock across two people"): a tap always sends, at any hour,
 * because a conversation waits in the other person's list until they open
 * Rahat; nothing is pushed to them. What the quiet hours change is what the
 * sender expects: a request sent inside them tells the sender when the
 * school's day starts again, and the message still goes.
 *
 * The hours are the school's (the quiet_hours setting, 9 pm to 6 am until
 * the admin sets others; lib/settings/registry.ts). A person's own hours,
 * inside the school's, come later (decision 13).
 *
 * Pure: no Supabase, no React.
 */

import { addDays, todayInIndia } from "@/lib/attendance/register";
import { clockInIndia, clockWords, quietEndAfter } from "@/lib/agent/schedule";
import type { QuietHours } from "@/lib/settings/registry";

/**
 * The line the sender sees after sending inside the school's quiet hours, or
 * null outside them: "It's after 9 pm, so Meera Iyer will most likely see
 * this after 6 am tomorrow. It's sent." The name is the recipient's as the
 * address book gave it ("The office" for the office).
 */
export function quietWarning(now: Date, quiet: QuietHours | null, recipient: string): string | null {
  const ends = quietEndAfter(now, quiet);
  if (!ends || !quiet) return null;
  const today = todayInIndia(now);
  const endsOn = todayInIndia(ends);
  const when = endsOn === addDays(today, 1) ? `after ${clockWords(quiet.to)} tomorrow` : `after ${clockWords(quiet.to)}`;
  const since = clockInIndia(now) >= quiet.from ? `It's after ${clockWords(quiet.from)}` : `It's before ${clockWords(quiet.to)}`;
  const who = recipient.startsWith("The ") ? `the ${recipient.slice(4)}` : recipient;
  return `${since}, so ${who} will most likely see this ${when}. It's sent.`;
}
