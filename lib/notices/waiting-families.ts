/**
 * Which families a notice with a deadline is still waiting on (requests,
 * R10, its last part; docs/communication.md, decisions 11 and 19).
 *
 * A notice to parents that asks something by a day, such as a trip consent,
 * is a family's deadline item. Its sender, the principal and the admin see
 * on the notice's page which families have not pressed Done (decision 11:
 * the sender "sees who is waiting and may nudge once"). The Class teacher
 * sees, on "Your Class", every such notice that reached their Section's
 * families, whoever sent it, and which of those families have not done it
 * (decision 19: "the Class teacher follows up with each"); each family opens
 * a new message about the child. The names are for families only: an
 * instruction to staff keeps counts, never names (lib/notices/reminder.ts).
 *
 * The database decides who reads which families (notice_waiting_families()
 * and class_family_notices(), migration 20261111010000).
 *
 * Pure: no Supabase, no React.
 */

import { REMINDER_WORDS } from "@/lib/notices/reminder";

/** One row of notice_waiting_families(). */
export type WaitingFamilyRow = {
  student_id: string;
  full_name: string;
  section_id: string | null;
  section_label: string | null;
  on_rahat: boolean;
};

/** A family not done, named by the child. */
export type WaitingFamily = {
  studentId: string;
  name: string;
  sectionId: string | null;
  sectionLabel: string | null;
  /** A parent is on Rahat today, so they can see a reminder and answer a message. */
  onRahat: boolean;
};

/** One row of class_family_notices(). */
export type ClassFamilyNoticeRow = {
  notice_id: string;
  title: string;
  body: string;
  sender_name: string;
  audience_label: string;
  sent_at: string;
  due_on: string;
  lead_days: number | null;
  level: string;
  reminded_at: string | null;
  families: number;
  done: number;
};

/** A notice on "Your Class" with the Section's families still to do it. */
export type ClassFamilyNotice = {
  id: string;
  title: string;
  body: string;
  senderName: string;
  audienceLabel: string;
  sentAt: string;
  dueOn: string;
  urgent: boolean;
  remindedAt: string | null;
  /** How many of the Section's families it reached, and how many have done it. */
  families: number;
  done: number;
  /** The Section's families who have not, by the child's name. */
  waiting: WaitingFamily[];
};

const families = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "family" : "families"}`;

export const WAITING_FAMILIES_WORDS = {
  /** The notice's own page, for its sender, the principal and the admin. */
  heading: "Families who haven't done it",
  count: (n: number) => (n === 1 ? "1 family hasn't done it yet." : `${families(n)} haven't done it yet.`),
  allDone: "Every family it reached has done it.",
  offRahat: "No parent on Rahat yet",
  /** "Message family": a new message about the child, the family chosen. */
  message: "Message family",
  /** Said aloud only: the visible words are short because the child's name stands beside the link. */
  messageAria: (name: string) => `Message family of ${firstName(name)}`,
  hint: "Rahat shows who hasn't done a notice to families so you can follow up. Notices to staff show counts only.",
  /** A Section's heading in the list: "3-A · 2 families". */
  section: (label: string, n: number) => `${label} · ${families(n)}`,
  notPlaced: "Not in a Section today",
  /** "Your Class". */
  yourClass: {
    heading: "Notices waiting on families",
    intro: (label: string) =>
      `Notices with a deadline sent to ${label}'s families, by you or anyone else, and which families haven't done them yet.`,
    none: (label: string) => `No notice to ${label}'s families is waiting on anyone.`,
    from: (sender: string, to: string, when: string) => `From ${sender}, to ${to} · ${when}`,
    due: (day: string) => `Deadline: ${day}`,
    overdue: (day: string) => `Overdue: the deadline was ${day}`,
    left: (left: number, of: number, label: string) => `${left.toLocaleString("en-IN")} of ${families(of)} in ${label} haven't done it`,
    urgent: "Urgent",
    read: "Read the notice",
    noText: "No text beyond the title.",
    reminded: (sender: string, day: string) => REMINDER_WORDS.families.received(sender, day),
  },
} as const;

/** A child's first name, for the spoken "Message family of Aarav". */
export function firstName(full: string): string {
  return full.trim().split(/\s+/)[0] ?? full;
}

/** The rows as the page shows them, in the database's order (Section, then name). */
export function waitingFamiliesOf(rows: readonly WaitingFamilyRow[]): WaitingFamily[] {
  return rows.map((r) => ({
    studentId: r.student_id,
    name: r.full_name,
    sectionId: r.section_id,
    sectionLabel: r.section_label,
    onRahat: r.on_rahat,
  }));
}

/** The waiting families by Section, in the database's order (Class, Section, then name). */
export function bySection(waiting: readonly WaitingFamily[]): { sectionId: string | null; label: string; families: WaitingFamily[] }[] {
  const groups: { sectionId: string | null; label: string; families: WaitingFamily[] }[] = [];
  for (const w of waiting) {
    const group = groups.find((g) => g.sectionId === w.sectionId);
    if (group) group.families.push(w);
    else groups.push({ sectionId: w.sectionId, label: w.sectionLabel ?? WAITING_FAMILIES_WORDS.notPlaced, families: [w] });
  }
  return groups;
}

/** How many of the waiting families a reminder would reach: those with a parent on Rahat. */
export const onRahatCount = (waiting: readonly WaitingFamily[]) => waiting.filter((w) => w.onRahat).length;

/**
 * The notices "Your Class" shows for one Section: those some of its families
 * have not done, each with those families (only the ones placed in the
 * Section, `waiting` already narrowed by the database to the Class teacher's
 * Sections), the soonest deadline first.
 */
export function classFamilyNotices(
  rows: readonly ClassFamilyNoticeRow[],
  waitingByNotice: ReadonlyMap<string, readonly WaitingFamily[]>,
  sectionId: string,
): ClassFamilyNotice[] {
  return rows
    .filter((r) => r.families > r.done)
    .map((r) => ({
      id: r.notice_id,
      title: r.title,
      body: r.body,
      senderName: r.sender_name,
      audienceLabel: r.audience_label,
      sentAt: r.sent_at,
      dueOn: r.due_on,
      urgent: r.level === "urgent",
      remindedAt: r.reminded_at,
      families: r.families,
      done: r.done,
      waiting: (waitingByNotice.get(r.notice_id) ?? []).filter((w) => w.sectionId === sectionId),
    }))
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || b.sentAt.localeCompare(a.sentAt) || a.id.localeCompare(b.id));
}

/** Whether a deadline has passed: from the day after it, in India (YYYY-MM-DD). */
export const isOverdue = (dueOn: string, today: string) => today > dueOn;
