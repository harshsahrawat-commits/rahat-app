/**
 * The one nudge on an instruction to staff (requests, R10;
 * docs/communication-plan.md, decision 19, the owner's answer 3a of 9
 * November 2026): the sender of "PT-2 marks in by Friday" sees counts only,
 * "18 of 23 done", and may press "Remind the 5 who haven't" once. Rahat never
 * names who has not done it (the owner, 3 November 2026: "I don't want to
 * enable the principal to monitor a teacher's work"). The reminder brings the
 * notice back into the bell of everyone it reached who has not pressed Done,
 * from that day, with "Reminded on 12 November" on its card.
 *
 * The database holds the rule (remind_notice(), migration 20261110190000):
 * only its sender, once, on a notice to staff with a deadline that still
 * stands and is not yet done by everyone. Notices to parents are not reminded
 * here.
 *
 * Pure: no Supabase, no React.
 */

export const REMINDER_WORDS = {
  button: (left: number) => `Remind the ${left} who haven't`,
  ask: (left: number) =>
    `Remind the ${left} who haven't done it yet? It comes back into their "Waiting for you" and their bell today. You can remind them once, and Rahat won't show you who they are.`,
  confirm: "Remind them",
  reminding: "Reminding…",
  keep: "Not now",
  /** The sender's page, once reminded. */
  sent: (day: string) => `You reminded everyone who hadn't done it on ${day}.`,
  /** The notice's page, for whoever it reached and has not done it. */
  received: (sender: string, day: string) => `${sender} reminded everyone who hadn't done it on ${day}.`,
  /** The card in "Waiting for you". */
  item: (day: string) => `Reminded on ${day}`,
  errors: {
    notYours: "Only the person who sent this notice can remind about it.",
    withdrawn: "This notice was withdrawn, so there's nothing to remind about.",
    notToStaff: "Only a notice to staff can be reminded.",
    noDeadline: "Only a notice with a deadline can be reminded.",
    already: "You've already reminded them once.",
    allDone: "Everyone has done it, so there's nobody to remind.",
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
};

const TO_STAFF: ReadonlySet<string> = new Set(["staff", "staff_classes", "staff_subject"]);

/** A notice as its sender's page reads it: enough to say whether it may be reminded. */
export type Remindable = {
  audience: string;
  dueOn: string | null;
  level: string;
  withdrawnAt: string | null;
  remindedAt: string | null;
  recipients: number;
  done: number;
  mine: boolean;
};

/**
 * How many the sender's "Remind the N who haven't" would remind, or 0 when
 * the page offers no reminder: not theirs, not to staff, no deadline, for
 * information only, withdrawn, reminded already, or done by everyone.
 */
export function remindableCount(n: Remindable): number {
  if (!n.mine || !TO_STAFF.has(n.audience) || !n.dueOn || n.level === "information") return 0;
  if (n.withdrawnAt || n.remindedAt) return 0;
  return Math.max(0, n.recipients - n.done);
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
