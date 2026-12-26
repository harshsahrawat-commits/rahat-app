/**
 * The one nudge on a notice with a deadline (requests, R10;
 * docs/communication.md, decisions 11 and 19).
 *
 * To staff (the owner's answer 3a of 9 November 2026): the sender of "PT-2
 * marks in by Friday" sees counts only, "18 of 23 done", and may press
 * "Remind staff (5)" once. Rahat never names who has not done it
 * (the owner, 3 November 2026: "I don't want to enable the principal to
 * monitor a teacher's work").
 *
 * To parents, a family's deadline item such as a trip consent (decision 11:
 * its sender "sees who is waiting and may nudge once"): the sender's page
 * names the families who have not done it (lib/notices/waiting-families.ts),
 * and "Remind families (4)" reminds those with a parent on
 * Rahat, once; a family with none would never see it.
 *
 * Either way the reminder brings the notice back into the bell and "Waiting
 * for you" of everyone it reached who has not pressed Done, from that day,
 * with "Reminded on 12 Nov 2026" on its card. The database holds the rule
 * (remind_notice(), migrations 20261110190000 and 20261111010000): only its
 * sender, once, on a notice with a deadline that still stands and is not yet
 * done by everyone.
 *
 * Pure: no Supabase, no React.
 */

export const REMINDER_WORDS = {
  button: (left: number) => `Remind staff (${left})`,
  ask: (left: number) =>
    `Remind the ${left} who ${left === 1 ? "hasn't" : "haven't"} done it yet? It comes back into their "Waiting for you" and their bell today. You can remind them once, and Rahat won't show you who they are.`,
  confirm: "Remind them",
  reminding: "Reminding…",
  keep: "Not now",
  /** The sender's page, once reminded. */
  sent: (day: string) => `You reminded everyone who hadn't done it on ${day}.`,
  /** The notice's page, for whoever it reached and has not done it. */
  received: (sender: string, day: string) => `${sender} reminded everyone who hadn't done it on ${day}.`,
  /**
   * A notice taken over from a colleague who left (L7a): it was reminded once, by her
   * or by whoever holds it now, and Rahat does not say which.
   */
  wasReminded: (day: string, families: boolean) => `${families ? "The families" : "Everyone"} who hadn't done it ${families ? "were" : "was"} reminded on ${day}.`,
  /** The card in "Waiting for you". */
  item: (day: string) => `Reminded on ${day}`,
  /** A notice to parents, whose page names the families not done. */
  families: {
    button: (left: number) => `Remind families (${left})`,
    ask: (left: number, offRahat: number) =>
      `Remind the ${left} ${left === 1 ? "family who hasn't" : "families who haven't"} done it yet? It comes back into their "Waiting for you" and their bell today. You can remind them once.` +
      (offRahat > 0
        ? ` ${offRahat === 1 ? "1 more family has" : `${offRahat} more families have`} no parent on Rahat yet, so ${offRahat === 1 ? "it" : "they"} won't see it.`
        : ""),
    sent: (day: string) => `You reminded the families who hadn't done it on ${day}.`,
    /** The family's page, while they have not done it. */
    received: (sender: string, day: string) => `${sender} reminded the families who hadn't done it on ${day}.`,
  },
  errors: {
    notYours: "Only the person who sent this notice can remind about it.",
    withdrawn: "This notice was withdrawn, so there's nothing to remind about.",
    notToStaff: "Only a notice to staff can be reminded.",
    noDeadline: "Only a notice with a deadline can be reminded.",
    already: "You've already reminded them once.",
    allDone: "Everyone has done it, so there's nobody to remind.",
    noneOnRahat: "None of the families who haven't done it has a parent on Rahat yet, so a reminder would reach nobody.",
    closed: "This notice was closed, so there's nothing to remind about.",
    couldnt: "Rahat couldn't send the reminder. Please try again.",
  },
} as const;

/** The database's refusals (remind_notice()'s hints), in the page's words. */
export const REMINDER_REFUSALS: Readonly<Record<string, string>> = {
  notice_not_yours: REMINDER_WORDS.errors.notYours,
  notice_withdrawn: REMINDER_WORDS.errors.withdrawn,
  notice_not_to_staff: REMINDER_WORDS.errors.notToStaff,
  notice_no_deadline: REMINDER_WORDS.errors.noDeadline,
  notice_reminded: REMINDER_WORDS.errors.already,
  notice_all_done: REMINDER_WORDS.errors.allDone,
  notice_none_on_rahat: REMINDER_WORDS.errors.noneOnRahat,
  notice_closed: REMINDER_WORDS.errors.closed,
};

const TO_STAFF: ReadonlySet<string> = new Set(["staff", "staff_classes", "staff_subject", "staff_department"]);
const TO_PARENTS: ReadonlySet<string> = new Set(["school", "classes", "section", "group", "student_group", "child"]);

/** Whether a notice went to parents (a family's item) rather than to staff. */
export const toParents = (audience: string) => TO_PARENTS.has(audience);

/** A notice as its sender's page reads it: enough to say whether it may be reminded. */
export type Remindable = {
  audience: string;
  dueOn: string | null;
  level: string;
  withdrawnAt: string | null;
  remindedAt: string | null;
  /** Closed past its deadline (should-have a46, lib/notices/closing.ts): reminded no more. */
  closedAt?: string | null;
  recipients: number;
  done: number;
  mine: boolean;
  /** To parents: how many of the families not done have a parent on Rahat today (notice_waiting_families()). */
  familiesOnRahat?: number;
};

/**
 * How many the sender's reminder would remind, or 0 when the page offers
 * none: not theirs, no deadline, for information only, withdrawn, closed,
 * reminded already, or done by everyone. To staff, everyone not done; to parents, the
 * families not done that have a parent on Rahat.
 */
export function remindableCount(n: Remindable): number {
  if (!n.mine || !n.dueOn || n.level === "information") return 0;
  if (n.withdrawnAt || n.closedAt || n.remindedAt) return 0;
  if (TO_STAFF.has(n.audience)) return Math.max(0, n.recipients - n.done);
  if (TO_PARENTS.has(n.audience)) return Math.max(0, n.familiesOnRahat ?? 0);
  return 0;
}

/** Whole days from one YYYY-MM-DD to a later one (0 when the second is not later). */
function daysUntil(from: string, to: string): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 86_400_000)) : 0;
}

/**
 * How many days before its deadline a reminded notice enters the bell: from
 * the day of the reminder, when that is earlier than it would anyway (its own
 * lead, or the bell's usual window). Undefined when the reminder changes
 * nothing, so the list keeps counting the window in school days.
 */
export function remindedStartsBefore(remindedOn: string, dueOn: string, usual: number): number | undefined {
  const before = daysUntil(remindedOn, dueOn);
  return before > usual ? before : undefined;
}
