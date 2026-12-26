/**
 * Late work (the owner, 27 November 2026, proposal 5a;
 * docs/communication.md, "Late work moves up the line"; migration
 * 20261128100000_late_work_moves_up.sql).
 *
 * Two kinds of conversation do not close themselves after seven quiet days, as
 * others do: work one member of staff asked of another with a needed-by day,
 * and a family's message to the office or a department that nobody has
 * answered yet. Once late, each reminds whoever has it, then reaches the one
 * above them, then the principal, and it stays open until it is answered,
 * done, declined or taken back. The database decides which requests these are
 * (request_late_from()); this is the same rule for a screen, so a
 * conversation's page never promises that Rahat will close one.
 *
 * Pure: no Supabase, no React.
 */

import type { WaitingItem } from "@/lib/waiting/items";
import { PAYSLIPS_JOB_KEY } from "@/lib/school/departments";
import { REQUEST_LIMITS, type RequestToJob } from "./compose";
import { ownFamilysQuestion } from "./messages";
import type { RequestPerson, RequestSummary } from "./read";

/** The words late work's screens use. */
export const LATE_WORK_WORDS = {
  /** Under a dated piece of work's title, in place of the day Rahat would close it. */
  staysOpen: "Rahat keeps this open until it's done, declined or taken back.",
  /** Under a family's unanswered message to the office or a department, in the same place. */
  staysOpenTillAnswered: "Rahat keeps this open until it's answered.",
} as const;

type LateFields = Pick<RequestSummary, "askerKind" | "neededBy" | "closesBy" | "recipient" | "lastMessageSide">;

/**
 * Whether a request is late work, or will be once late: work a member of
 * staff asked, with a needed-by day, of a member of staff, a department or the
 * office (never a substitution request, which its register closes); or a
 * family's message to the office or a department whose last message is still
 * the family's. The same rule as request_late_from() in the database.
 */
export function isLateWork(r: LateFields): boolean {
  if (r.closesBy !== null || r.recipient === null) return false;
  const to = r.recipient.kind;
  if (r.askerKind === "staff") return r.neededBy !== null && (to === "staff" || to === "office" || to === "department");
  return r.lastMessageSide === "asker" && (to === "office" || to === "department");
}

/** The line under an open conversation's title for late work, or null when Rahat's usual closing day applies. */
export function lateWorkLine(r: LateFields): string | null {
  if (!isLateWork(r)) return null;
  return r.askerKind === "staff" ? LATE_WORK_WORDS.staysOpen : LATE_WORK_WORDS.staysOpenTillAnswered;
}

// ─── "Waiting for you" ───────────────────────────────────────────────────────
//
// late_work_i_see() gives each person their late work: what they hold (the
// reminder) and what reached them as the one above or the principal. In
// "Waiting for you" (the owner's proposal 2a, 27 November 2026: "escalated
// late work arrives in her Waiting for you like any other task") each is one
// item: "Late: Payslip question" with "From Mrs Sharma · 3 school days late ·
// With Mr Arun (Finance)". A conversation that already waits for the person
// (lib/requests/news.ts) is not shown twice: it carries the lateness in its
// own second line instead. Whoever may open the conversation opens it; the
// one above who may not (the principal, a head of someone's own question)
// gets "Ask Mr Arun" instead, a new message to whoever has it
// (lateAskHref()), never the conversation's words.

/** One row of late_work_i_see(). */
export type LateWorkRow = {
  request_id: string;
  reached_as: string;
  reached_at: string;
  kind: string;
  title: string;
  asker_kind: string;
  asker_name: string;
  holder_staff_id: string | null;
  holder_name: string | null;
  department_name: string | null;
  needed_by: string | null;
  late_from: string;
  school_days_late: number;
  opens: boolean;
  /**
   * A salary question (audit F-129): inside Finance only those who look after
   * salaries read it, so "Ask" writes to them alone (audit F-034 b, migration
   * 20261222220000).
   */
  about_pay: boolean;
  /** The department it went to, for work to a department; null for work to a person. */
  department_id: string | null;
  /**
   * Whether whoever holds a salary question still reads salary questions (always true for other work, or when
   * nobody holds it): "Ask" writes to them about it only then, since Rahat never sends a salary question to anyone
   * else (audit F-129).
   */
  holder_looks_after_salaries: boolean;
};

export const LATE_ITEM_WORDS = {
  what: (title: string) => `Late: ${title}`,
  from: (asker: string) => `From ${asker}`,
  daysLate: (n: number) => (n === 1 ? "1 school day late" : `${n} school days late`),
  withHolder: (holder: string, department: string | null) => (department ? `With ${holder} (${department})` : `With ${holder}`),
  withDepartment: (department: string) => `With ${department}, nobody handling it yet`,
  open: "Open",
  ask: (who: string) => `Ask ${who}`,
  /** New message from a late item: its title to begin with, within a request title's length. */
  askTitle: (title: string) => {
    const t = `About: ${title.trim()}`;
    return t.length <= REQUEST_LIMITS.title ? t : `${t.slice(0, REQUEST_LIMITS.title - 1).trimEnd()}…`;
  },
} as const;

/** The department as the item names it: "the office" mid-sentence, a department by its name. */
const departmentWords = (name: string | null) => (name === "The office" ? "the office" : name);

/** Whom "Ask …" writes to: whoever has it, else the department nobody in which has taken it. */
export function lateAskee(row: Pick<LateWorkRow, "holder_name" | "department_name">): string | null {
  return row.holder_name ?? departmentWords(row.department_name);
}

/**
 * How "Ask …" writes: to the person who has it; to the department nobody in
 * which has taken it; or, for a salary question nobody has taken, to the
 * department for Finance's Payslips job, which makes the new conversation a
 * salary question too, read inside Finance only by those who look after
 * salaries (audit F-129; audit F-034 b, migration 20261222220000). Asked of
 * the person who has a salary question, it names the Payslips job too, so
 * if they leave and it moves on, only those who look after salaries read it
 * (the second sensitive review of #1540).
 */
export function lateAskRoute(row: Pick<LateWorkRow, "holder_staff_id" | "about_pay">): {
  to: "person" | "department" | "salaries";
  toJob: RequestToJob | null;
} {
  if (row.holder_staff_id !== null) return { to: "person", toJob: row.about_pay ? PAYSLIPS_JOB_KEY : null };
  return row.about_pay ? { to: "salaries", toJob: PAYSLIPS_JOB_KEY } : { to: "department", toJob: null };
}

/**
 * A salary question held by someone who no longer looks after salaries:
 * "Ask …" cannot write to them about it, since Rahat never sends them a
 * salary question (send_request(); audit F-129). Rahat's clock gives a
 * department's one back to those who do.
 */
export function holderLeftSalaries(row: Pick<LateWorkRow, "holder_staff_id" | "about_pay" | "holder_looks_after_salaries">): boolean {
  return row.about_pay && row.holder_staff_id !== null && !row.holder_looks_after_salaries;
}

/**
 * Whom the "Ask …" form offers, from the person's address book and the
 * departments they may write to: the one person who has it; else the office
 * or the department nobody in which has taken it, a department by its id.
 * A salary question waiting in the office (Finance switched off, its work
 * gone there) is offered as a department, by the office's own id, so the
 * form can name the Payslips job and only those there who look after
 * salaries read it (lateAskRoute(); send_request() takes the office that way).
 * Empty when the form can no longer write there, or when whoever has a
 * salary question no longer looks after salaries (holderLeftSalaries()).
 */
export function lateAskPeople(
  row: Pick<LateWorkRow, "holder_staff_id" | "about_pay" | "department_name" | "department_id" | "holder_looks_after_salaries">,
  book: readonly RequestPerson[],
  departments: readonly RequestPerson[],
): RequestPerson[] {
  if (holderLeftSalaries(row)) return [];
  if (row.holder_staff_id !== null) return book.filter((p) => p.kind === "staff" && p.staffId === row.holder_staff_id);
  if (row.department_name === "The office") {
    const office = book.filter((p) => p.kind === "office");
    if (!lateAskRoute(row).toJob) return office;
    return row.department_id ? office.map((p) => ({ ...p, kind: "department" as const, departmentId: row.department_id })) : [];
  }
  return departments.filter((d) => d.departmentId === row.department_id);
}

/** New message to whoever has a piece of late work, from its item. */
export function lateAskHref(slug: string, requestId: string): string {
  return `/${slug}/messages/new?late=${encodeURIComponent(requestId)}`;
}

const istDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso));

/** The item's second line: who asked, how late, and with whom. */
export function lateDetail(row: LateWorkRow): string {
  const w = LATE_ITEM_WORDS;
  // Whoever holds it is never told who has it: it is them, or their department.
  const where =
    row.reached_as === "holder"
      ? null
      : row.holder_name !== null
        ? w.withHolder(row.holder_name, departmentWords(row.department_name))
        : row.department_name !== null
          ? w.withDepartment(departmentWords(row.department_name)!)
          : null;
  return [w.from(row.asker_name), w.daysLate(row.school_days_late), where].filter(Boolean).join(" · ");
}

/**
 * The person's late work without their own family's questions (#934).
 * late_work_i_see() leaves out a member of staff's own question, never one
 * their family wrote from the parent side: that is never theirs to answer or
 * chase from the staff side, so Mrs Iyer (office clerk; Aarav's mother) is not
 * told "Late: Aarav's bus pass" from herself, also when her parent side lists
 * no child any more and the question stands on her staff lists (#1593).
 * `conversations` are the ones the person reads, each on its side
 * (lib/requests/read.ts, staffMe); a late row they cannot read (an item
 * moved up the line to them) is kept.
 */
export function lateWorkOnStaffSide(rows: readonly LateWorkRow[], conversations: readonly RequestSummary[], staffId: string): LateWorkRow[] {
  const theirFamilys = new Set(conversations.filter((r) => ownFamilysQuestion(r, staffId)).map((r) => r.id));
  return rows.filter((r) => !theirFamilys.has(r.request_id));
}

/**
 * The person's late work as items of "Waiting for you", with the
 * conversations already waiting for them: a conversation that waits for them
 * carries its lateness in its second line; the rest become items of their
 * own. Answers the conversations (changed where late) and the new items.
 */
export function withLateWork<T extends WaitingItem>(
  slug: string,
  rows: readonly LateWorkRow[],
  conversations: readonly T[],
): { conversations: T[]; items: WaitingItem[] } {
  const w = LATE_ITEM_WORDS;
  const byId = new Map(rows.map((r) => [r.request_id, r]));
  const shown = new Set<string>();
  const merged = conversations.map((c) => {
    const row = byId.get(c.key.replace(/^request:/, ""));
    if (!row || c.key !== `request:${row.request_id}`) return c;
    shown.add(row.request_id);
    return { ...c, detail: [w.daysLate(row.school_days_late), c.detail].filter(Boolean).join(" · ") };
  });
  const items: WaitingItem[] = rows
    .filter((r) => !shown.has(r.request_id))
    .map((r) => {
      const askee = r.opens ? null : lateAskee(r);
      return {
        key: `late:${r.request_id}`,
        what: w.what(r.title),
        detail: lateDetail(r),
        dueOn: r.needed_by,
        arrivedOn: istDay(r.reached_at),
        arrived: r.needed_by === null ? "Reached you" : null,
        urgent: false,
        href: askee ? lateAskHref(slug, r.request_id) : `/${slug}/messages/${r.request_id}`,
        action: askee ? w.ask(askee) : w.open,
      };
    });
  return { conversations: merged, items };
}

/** New message from a late item's "Ask …" (app/[school]/messages/new, ?late=). */
export const LATE_COMPOSE_WORDS = {
  back: "← Waiting for you",
  heading: (who: string) => `Ask ${who}`,
  /** `to`: a person, a department, or a department's salary question, which only those who look after salaries read. */
  intro: (title: string, daysLate: string, to: "person" | "department" | "salaries") =>
    to === "salaries"
      ? `About "${title}", ${daysLate}. Your message is a new conversation, read by you and only those in the department who look after salaries; the late work's own messages stay with its two sides.`
      : to === "department"
        ? `About "${title}", ${daysLate}. Your message is a new conversation, read by you and everyone who handles the department's messages; the late work's own messages stay with its two sides.`
        : `About "${title}", ${daysLate}. Your message is a new conversation: only you and they read it, and the late work's own messages stay with its two sides.`,
  toLegend: "To",
  toHint: "Whoever has the late work.",
  gone: (who: string) => `${who.charAt(0).toUpperCase()}${who.slice(1)} can't be written to on Rahat now.`,
  /** Whoever has a salary question no longer looks after salaries (holderLeftSalaries()). */
  noSalaries: (who: string) => `${who} no longer looks after salaries, so this can't be asked of them on Rahat.`,
  other: "New message",
} as const;
