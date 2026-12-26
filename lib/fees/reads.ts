/**
 * The reads behind the Fee plan page (docs/fees.md, part 2): who may open it,
 * the school's current session, and the plan for it with its heads, amounts
 * and concessions.
 *
 * Every page asks feesForPage() first: the signed-in person's staff row in
 * the school of the address (staffForPage), and the database's own answer
 * that they keep fees there today with the module on (schools_i_keep_fees(),
 * the rule the fee tables' write rules keep), which answers the admin too.
 * Everyone else finds the page not there.
 *
 * Every read is through the person's own client, so the database's read
 * rules hold as well. A failed read throws, through readData(), so the page
 * shows "couldn't load" rather than an empty plan.
 */

import { cache } from "react";
import { staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { sectionLabel } from "@/lib/school/labels";
import { taxYears, type TaxYear } from "./tax";
import { addTotals, totalsByChild, type ChildTotals } from "./totals";
import type { SchoolMonth } from "./not-paid";
import { stillOwed, type LeaverOwed } from "./owed";

/** Whether this person keeps fees at this school, as the database answers it. */
export async function keepsFeesAt(actor: Pick<StaffActor, "supabase" | "schoolId">): Promise<boolean> {
  const schools = readData(await actor.supabase.rpc("schools_i_keep_fees")) ?? [];
  return schools.includes(actor.schoolId);
}

/** Whether the school uses Rahat's fees today, as the database answers it for this person (fees_on()). */
export async function feesOnAt(actor: Pick<StaffActor, "supabase" | "schoolId">): Promise<boolean> {
  return readData(await actor.supabase.rpc("fees_on", { s: actor.schoolId })) === true;
}

/** The person and the school, when they keep fees there today; null otherwise, and the page answers not found. */
export const feesForPage = cache(async (slug: string): Promise<StaffActor | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  return (await keepsFeesAt(actor)) ? actor : null;
});

export type CurrentSession = { id: string; name: string; startsOn: string };

/** The school's current session, or null while it has none. */
export async function readCurrentSession(actor: Pick<StaffActor, "supabase" | "schoolId">): Promise<CurrentSession | null> {
  const school = readData(await actor.supabase.from("schools").select("current_session_id").eq("id", actor.schoolId).maybeSingle());
  const id = school?.current_session_id;
  if (!id) return null;
  const session = readData(await actor.supabase.from("academic_sessions").select("id, name, starts_on").eq("id", id).eq("school_id", actor.schoolId).maybeSingle());
  return session ? { id: session.id, name: session.name, startsOn: session.starts_on } : null;
}

export type FeeHead = { id: string; name: string; chargedBy: "class" | "choice"; months: number[]; dueDay: number };
export type FeeRate = { id: string; headId: string; classLevelId: string | null; choice: string | null; amount: number };
export type FeeConcession = { id: string; name: string; percent: number; headIds: string[] };
export type ClassLevel = { id: string; name: string };

export type FeePlan = {
  id: string;
  combine: "larger" | "add";
  heads: FeeHead[];
  rates: FeeRate[];
  concessions: FeeConcession[];
};

/** The school's Classes, in their own order, for the amounts by Class. */
export async function readClassLevels(actor: Pick<StaffActor, "supabase" | "schoolId">): Promise<ClassLevel[]> {
  const rows =
    readData(await actor.supabase.from("class_levels").select("id, name, sort_order").eq("school_id", actor.schoolId).order("sort_order").order("name")) ?? [];
  return rows.map((r) => ({ id: r.id, name: r.name }));
}

/** The plan for a session with everything that hangs off it; null while the school has none for it. */
export async function readFeePlan(actor: Pick<StaffActor, "supabase" | "schoolId">, sessionId: string): Promise<FeePlan | null> {
  const { supabase, schoolId } = actor;
  const plan = readData(
    await supabase.from("fee_plans").select("id, concessions_combine").eq("school_id", schoolId).eq("session_id", sessionId).maybeSingle(),
  );
  if (!plan) return null;
  const [heads, concessions] = await Promise.all([
    supabase
      .from("fee_heads")
      .select("id, name, charged_by, months, due_day, sort_order, created_at")
      .eq("school_id", schoolId)
      .eq("plan_id", plan.id)
      // The Library's head (docs/library.md, part 3) is Rahat's own: it has no amounts to type and nobody may change it.
      .neq("charged_by", "library")
      .order("sort_order")
      .order("created_at"),
    supabase.from("fee_concessions").select("id, name, percent, created_at").eq("school_id", schoolId).eq("plan_id", plan.id).order("created_at"),
  ]);
  const headRows = readData(heads) ?? [];
  const concessionRows = readData(concessions) ?? [];
  const headIds = headRows.map((h) => h.id);
  const concessionIds = concessionRows.map((c) => c.id);
  const [rates, links] = await Promise.all([
    headIds.length
      ? supabase.from("fee_rates").select("id, head_id, class_level_id, choice, amount").eq("school_id", schoolId).in("head_id", headIds).order("choice")
      : Promise.resolve({ data: [], error: null }),
    concessionIds.length
      ? supabase.from("fee_concession_heads").select("concession_id, head_id").eq("school_id", schoolId).in("concession_id", concessionIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const rateRows = readData(rates) ?? [];
  const linkRows = readData(links) ?? [];
  return {
    id: plan.id,
    combine: plan.concessions_combine === "add" ? "add" : "larger",
    heads: headRows.map((h) => ({
      id: h.id,
      name: h.name,
      chargedBy: h.charged_by === "choice" ? "choice" : "class",
      months: h.months,
      dueDay: h.due_day,
    })),
    rates: rateRows.map((r) => ({ id: r.id, headId: r.head_id, classLevelId: r.class_level_id, choice: r.choice, amount: Number(r.amount) })),
    concessions: concessionRows.map((c) => ({
      id: c.id,
      name: c.name,
      percent: Number(c.percent),
      headIds: linkRows.filter((l) => l.concession_id === c.id).map((l) => l.head_id),
    })),
  };
}

// ─── The Fees page by Class, a Section's children, one child ────────────────

/** Every row of a read, page by page until an empty page (a short page proves nothing; lib/register.ts). */
/**
 * Each leaving child's last day at the school, by child, for whoever keeps fees (fee_leavers(), audit d55): the
 * child and the day, never why or who told it. The day the office recorded, else the day the family told; only
 * days from the current session's first day on. Paged, and a failed read throws.
 */
export async function readFeeLeavers(actor: Pick<StaffActor, "supabase" | "schoolId">): Promise<Map<string, string>> {
  const rows = await everyRow((from, to) =>
    actor.supabase.rpc("fee_leavers", { s: actor.schoolId }).order("student_id", { ascending: true }).range(from, to),
  );
  return new Map(rows.map((r) => [r.student_id, r.last_day]));
}

export async function everyRow<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const got = readData(await page(from, from + 999)) ?? [];
    if (got.length === 0) break;
    rows.push(...got);
  }
  return rows;
}

type SectionNames = { name: string | null; class_levels: { id?: string; name: string; short_name: string; sort_order: number } | null } | null;

const sectionName = (s: SectionNames) =>
  s?.class_levels ? sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name) : null;

export type FeeSection = { id: string; label: string; children: number; totals: ChildTotals };
export type FeeClass = { id: string; name: string; sections: FeeSection[]; totals: ChildTotals };

/** What every child of the school owes, month by month, what stands paid and what waits, as the database works it out (fee_school_months()). */
export async function schoolMonths(actor: Pick<StaffActor, "supabase" | "schoolId">, sessionId: string): Promise<SchoolMonth[]> {
  // One row a child, a month and a due day: a school's session runs to many
  // thousand, past the 1,000 one request returns, so read it page by page in
  // an order that leaves no two rows tied, or a page could repeat or skip one.
  const rows = await everyRow((from, to) =>
    actor.supabase
      .rpc("fee_school_months", { s: actor.schoolId, p_session: sessionId })
      .order("student_id", { ascending: true })
      .order("month", { ascending: true })
      .order("due_on", { ascending: true })
      .range(from, to),
  );
  return rows.map((r) => ({
    student_id: r.student_id,
    month: r.month,
    due: Number(r.due),
    due_on: r.due_on,
    paid: Number(r.paid),
    waiting: Number(r.waiting),
  }));
}

/**
 * The session's Classes and Sections, each with how many children it holds
 * today and what they owe this month and so far. A child counts in the
 * Section they are in today.
 */
export async function readFeesByClass(actor: Pick<StaffActor, "supabase" | "schoolId">, sessionId: string, today: string): Promise<FeeClass[]> {
  const { supabase, schoolId } = actor;
  const [sections, places, months] = await Promise.all([
    supabase.from("sections").select("id, name, class_levels(id, name, short_name, sort_order)").eq("school_id", schoolId).eq("session_id", sessionId),
    everyRow((from, to) =>
      supabase
        .from("enrollments")
        .select("student_id, section_id")
        .eq("school_id", schoolId)
        .eq("session_id", sessionId)
        .neq("status", "entered_in_error")
        .lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`)
        .order("id", { ascending: true })
        .range(from, to),
    ),
    schoolMonths(actor, sessionId),
  ]);
  const totals = totalsByChild(months, today);
  const bySection = new Map<string, Set<string>>();
  for (const p of places) bySection.set(p.section_id, (bySection.get(p.section_id) ?? new Set()).add(p.student_id));
  const sorted = (readData(sections) ?? [])
    .filter((s) => s.class_levels)
    // Two Classes may share a place in the order, so the Class itself breaks the tie before its Sections are ordered.
    .sort(
      (a, b) =>
        a.class_levels!.sort_order - b.class_levels!.sort_order ||
        a.class_levels!.name.localeCompare(b.class_levels!.name, "en", { numeric: true }) ||
        a.class_levels!.id.localeCompare(b.class_levels!.id) ||
        (a.name ?? "").localeCompare(b.name ?? "", "en", { numeric: true }),
    );
  const classes: FeeClass[] = [];
  for (const s of sorted) {
    const { id, name } = s.class_levels!;
    let row = classes.at(-1);
    if (!row || row.id !== id) {
      row = { id, name, sections: [], totals: { thisMonth: 0, soFar: 0, session: 0, paidSoFar: 0 } };
      classes.push(row);
    }
    const children = [...(bySection.get(s.id) ?? [])];
    row.sections.push({ id: s.id, label: sectionName(s) ?? name, children: children.length, totals: addTotals(children.map((id) => totals.get(id))) });
  }
  for (const c of classes) c.totals = addTotals(c.sections.map((s) => s.totals));
  return classes;
}

export type FeeChild = { id: string; name: string; admissionNo: string | null; rollNo: string | null; totals: ChildTotals };

/** One Section of this school's session, with its children today and what each owes; null when it is not one. */
export async function readSectionFees(
  actor: Pick<StaffActor, "supabase" | "schoolId">,
  sessionId: string,
  sectionId: string,
  today: string,
): Promise<{ label: string; children: FeeChild[] } | null> {
  const { supabase, schoolId } = actor;
  const section = readData(
    await supabase.from("sections").select("id, name, class_levels(name, short_name, sort_order)").eq("id", sectionId).eq("school_id", schoolId).eq("session_id", sessionId).maybeSingle(),
  );
  if (!section) return null;
  const [rows, months] = await Promise.all([
    everyRow((from, to) =>
      supabase
        .from("enrollments")
        .select("roll_no, students!inner(id, full_name, admission_no)")
        .eq("school_id", schoolId)
        .eq("section_id", sectionId)
        // A place entered by mistake charges nothing (fee_months_of()), so it lists nobody here either.
        .neq("status", "entered_in_error")
        .lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`)
        .order("id", { ascending: true })
        .range(from, to),
    ),
    schoolMonths(actor, sessionId),
  ]);
  const totals = totalsByChild(months, today);
  const none: ChildTotals = { thisMonth: 0, soFar: 0, session: 0, paidSoFar: 0 };
  const children = rows
    .map((r) => ({ id: r.students.id, name: r.students.full_name, admissionNo: r.students.admission_no, rollNo: r.roll_no, totals: totals.get(r.students.id) ?? none }))
    .sort((a, b) => (a.rollNo ?? "").localeCompare(b.rollNo ?? "", "en", { numeric: true }) || a.name.localeCompare(b.name));
  return { label: sectionName(section) ?? "", children };
}

export type FeeLine = {
  month: string;
  headId: string;
  head: string;
  choice: string | null;
  amount: number;
  concession: number;
  due: number;
  dueOn: string;
  /** What stands paid of it: the payments neither returned nor cancelled (docs/fees.md, part 3). */
  paid: number;
};
export type ChildChoice = { id: string; headId: string; choice: string; from: string; to: string | null };
export type ChildConcession = { id: string; concessionId: string; from: string; to: string | null };

/** One child of this school: what they owe month by month, and their choices and concessions; null when not this school's. */
export async function readChildFees(
  actor: Pick<StaffActor, "supabase" | "schoolId">,
  sessionId: string,
  studentId: string,
): Promise<{ name: string; admissionNo: string | null; lines: FeeLine[]; choices: ChildChoice[]; concessions: ChildConcession[] } | null> {
  const { supabase, schoolId } = actor;
  const child = readData(await supabase.from("students").select("id, full_name, admission_no").eq("id", studentId).eq("school_id", schoolId).maybeSingle());
  if (!child) return null;
  const [lines, choices, concessions] = await Promise.all([
    supabase.rpc("fee_child_months", { s: schoolId, stu: studentId, p_session: sessionId }),
    supabase.from("fee_child_choices").select("id, head_id, choice, from_month, to_month").eq("school_id", schoolId).eq("student_id", studentId).order("from_month"),
    supabase.from("fee_child_concessions").select("id, concession_id, from_month, to_month").eq("school_id", schoolId).eq("student_id", studentId).order("from_month"),
  ]);
  return {
    name: child.full_name,
    admissionNo: child.admission_no,
    lines: (readData(lines) ?? []).map((l) => ({
      month: l.month,
      headId: l.head_id,
      head: l.head,
      choice: l.choice,
      amount: Number(l.amount),
      concession: Number(l.concession),
      due: Number(l.due),
      dueOn: l.due_on,
      paid: Number(l.paid),
    })),
    choices: (readData(choices) ?? []).map((c) => ({ id: c.id, headId: c.head_id, choice: c.choice, from: c.from_month, to: c.to_month })),
    concessions: (readData(concessions) ?? []).map((c) => ({ id: c.id, concessionId: c.concession_id, from: c.from_month, to: c.to_month })),
  };
}

/**
 * What a leaving child's family still owes up to their last day, for whoever
 * keeps fees (Accounts, the admin), who follows it up during the notice
 * period (Harsh, 2 December 2026, option a; audit F-021, item d55). It
 * counts every session of the school that began by the last day, so March's
 * fees still show for a child leaving in April, whether or not the next
 * session is set up yet (fee_months_of() charges a session only for the
 * months the child was on its roll). onFeesPage says whether the child's
 * fees page reaches every month counted: it shows the current session and,
 * under Earlier years, every session before it in which the child was
 * charged (#1606, docs/fees.md, part 10), so only a month owed in a session
 * after the current one, while the school has not made it current yet, is
 * out of its reach.
 * Null for anyone else, so nobody new learns what a family owes; null when
 * the day comes before every session; and null when nothing is owed so far
 * but the month of the last day is not charged yet (its session has no dates,
 * no fee plan, or no place for the child), since "No fees owed" would then
 * leave out its months. A sum already owed always shows.
 */
export async function readLeaverOwed(
  actor: Pick<StaffActor, "supabase" | "schoolId">,
  studentId: string,
  lastDay: string,
): Promise<LeaverOwed | null> {
  if (!(await keepsFeesAt(actor))) return null;
  const [sessions, school] = await Promise.all([
    actor.supabase.from("academic_sessions").select("id, ends_on").eq("school_id", actor.schoolId).lte("starts_on", lastDay).order("starts_on"),
    actor.supabase.from("schools").select("current_session_id").eq("id", actor.schoolId).maybeSingle(),
  ]);
  const begun = readData(sessions) ?? [];
  const counted = begun.map((s) => s.id);
  if (counted.length === 0) return null;
  const current = readData(school)?.current_session_id ?? null;
  const fees = await Promise.all(counted.map((id) => readChildFees(actor, id, studentId)));
  if (fees.some((f) => !f)) return null;
  const lines = fees.map((f) => f?.lines ?? []);
  // Whether the month of the last day is charged yet: a session ending in that month or later that already holds fee
  // lines for the child. A session with dates but no fee plan, or no place for the child, charges nothing
  // (fee_months_of()), and a session's last month is charged whole, so months are compared, not days.
  const reachesLastDay = begun.some((s, i) => s.ends_on.slice(0, 7) >= lastDay.slice(0, 7) && lines[i].length > 0);
  // A session after the current one is not on the fees page yet; the current one and those before it are (#1606).
  const at = current === null ? -1 : counted.indexOf(current);
  const afterCurrent = counted.some((_, i) => at >= 0 && i > at && stillOwed(lines[i], lastDay).amount > 0);
  const owed = stillOwed(lines.flat(), lastDay);
  // Nothing owed so far, with the last day's session not set up: "No fees owed" would leave out its months, so nothing shows.
  if (owed.amount === 0 && !reachesLastDay) return null;
  return { ...owed, onFeesPage: current !== null && !afterCurrent };
}

// ─── A child's payments (docs/fees.md, parts 3 and 4) ───────────────────────

/**
 * A receipt or cancellation as the payments list shows it: printed or not,
 * whether the family can see it yet (Show family, when showing it failed),
 * and since when it has been numbered.
 */
export type FeeIssue = { id: string; number: string; printed: boolean; shown: boolean; numberedAt: string };

export type FeePayment = {
  id: string;
  receivedOn: string;
  way: string;
  reference: string | null;
  payer: string | null;
  amount: number;
  status: "received" | "returned" | "cancelled";
  statusOn: string | null;
  statusNote: string | null;
  receipt: FeeIssue | null;
  cancellation: FeeIssue | null;
};

/** A child's payments for a session, the newest first, each with its receipt and any cancellation. */
export async function readChildPayments(
  actor: Pick<StaffActor, "supabase" | "schoolId">,
  sessionId: string,
  studentId: string,
): Promise<FeePayment[]> {
  const { supabase, schoolId } = actor;
  const rows =
    readData(
      await supabase
        .from("fee_payments")
        .select("id, received_on, way, reference, payer, amount, status, status_on, status_note, receipt_id, cancellation_id, recorded_at")
        .eq("school_id", schoolId)
        .eq("student_id", studentId)
        .eq("session_id", sessionId)
        .order("received_on", { ascending: false })
        .order("recorded_at", { ascending: false }),
    ) ?? [];
  const ids = rows.flatMap((r) => [r.receipt_id, r.cancellation_id]).filter((id): id is string => id !== null);
  const issues = ids.length
    ? (readData(await supabase.from("issued_documents").select("id, number, pdf_file_id, family_visible_from, issued_at").eq("school_id", schoolId).in("id", ids)) ?? [])
    : [];
  const byId = new Map(issues.map((i) => [i.id, { id: i.id, number: i.number, printed: i.pdf_file_id !== null, shown: i.family_visible_from !== null, numberedAt: i.issued_at }]));
  return rows.map((r) => ({
    id: r.id,
    receivedOn: r.received_on,
    way: r.way,
    reference: r.reference,
    payer: r.payer,
    amount: Number(r.amount),
    status: r.status === "returned" ? "returned" : r.status === "cancelled" ? "cancelled" : "received",
    statusOn: r.status_on,
    statusNote: r.status_note,
    receipt: byId.get(r.receipt_id) ?? null,
    cancellation: r.cancellation_id ? (byId.get(r.cancellation_id) ?? null) : null,
  }));
}

/** A receipt or cancellation that is printed and filed but that the family can't see, because showing it failed: Show family offers it. */
export function mayShowFamily(issue: FeeIssue | null): issue is FeeIssue {
  return !!issue && issue.printed && !issue.shown;
}

/**
 * Whether a receipt or cancellation may be printed again now: it was never
 * printed and was numbered more than ten minutes ago, as fees_print_again()
 * decides (the database answers again when it is pressed).
 */
export function mayPrintAgain(issue: FeeIssue | null, now: Date): boolean {
  if (!issue || issue.printed) return false;
  return now.getTime() - new Date(issue.numberedAt).getTime() > 10 * 60 * 1000;
}

// ─── The yearly fee certificate for income tax (docs/fees.md, part 9) ───────

/** One session's fee heads, each with the school's answer to whether it counts for income tax; null until it gives one. */
export type TaxHeads = { sessionId: string; session: string; heads: { id: string; name: string; counts: boolean | null }[] };

/**
 * Every session's fee heads, the newest session first: a certificate for the
 * year that ended counts what was paid under that session's heads, and a
 * plan of its own for the new session changes nothing there.
 */
export async function readTaxHeads(actor: Pick<StaffActor, "supabase" | "schoolId">): Promise<TaxHeads[]> {
  const { supabase, schoolId } = actor;
  const plans = readData(await supabase.from("fee_plans").select("id, session_id").eq("school_id", schoolId)) ?? [];
  if (plans.length === 0) return [];
  const [sessions, heads] = await Promise.all([
    supabase.from("academic_sessions").select("id, name, starts_on").eq("school_id", schoolId).in("id", plans.map((p) => p.session_id)).order("starts_on", { ascending: false }),
    everyRow((from, to) =>
      supabase
        .from("fee_heads")
        .select("id, plan_id, name, counts_for_tax")
        .eq("school_id", schoolId)
        // The Library's own head never counts (20261224220000), so there is nothing to mark.
        .neq("charged_by", "library")
        .order("sort_order")
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
  ]);
  const planOf = new Map(plans.map((p) => [p.session_id, p.id]));
  return (readData(sessions) ?? [])
    .map((s) => ({
      sessionId: s.id,
      session: s.name,
      heads: heads.filter((h) => h.plan_id === planOf.get(s.id)).map((h) => ({ id: h.id, name: h.name, counts: h.counts_for_tax })),
    }))
    .filter((s) => s.heads.length > 0);
}

/** A child's tax years, whatever session the school is in now and whether or not the child is still here. */
export async function readChildTaxYears(actor: Pick<StaffActor, "supabase" | "schoolId">, studentId: string): Promise<TaxYear[]> {
  return taxYears(readData(await actor.supabase.rpc("fees_tax_years", { s: actor.schoolId, stu: studentId })) ?? []);
}
