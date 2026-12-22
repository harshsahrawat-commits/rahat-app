/**
 * Applying a school's week-two plan, after the heads' go-ahead
 * (docs/adapting-plan.md, section 5.5; pull request A12, part 2): which
 * version is applied, what goes into the school as one batch, and the count
 * code makes once the batch is in. This is the plain core, with no database:
 * the applying reads the case, asks batchFor() what to write, writes it
 * through the school's own records and keeps each record's state before and
 * after in the case (case_applications, case_applied_changes; migration
 * 20261128140000), then hands countAfter() what the school's Rahat now holds.
 *
 * WHAT THE HEADS AGREED, AND NOTHING ELSE. The version applied is the one
 * carrying the go-ahead. The case is made into a plan again, now, with the
 * owner's own lines that version kept (who is in Finance, who will be able to
 * see what), and it must say exactly what the version says: a finding struck,
 * a reading set aside or a choice changed since the go-ahead means the heads
 * agreed to something else, so nothing is applied until the owner makes a new
 * version, checks it and records the go-ahead on it.
 *
 * NO MODEL. Plain code decides every line. A model never applies a change.
 *
 * Pure: no Supabase, no React.
 */

import { planBody, planNow, readingsInPlan, samePlan, savedPlan, type PlanCase, type SavedPlan } from "@/app/team/[school]/plan/plan-view";
import type { PlanCheck, RuleLine } from "./plan";

/** One version of the plan, as the case keeps it. */
export type PlanVersion = { id: string; version_no: number; body: unknown; go_ahead_at: string | null };

/** One time the plan was applied, as the case keeps it. */
export type Application = { id: string; plan_id: string; put_back_at: string | null };

/** A reading of one of the school's documents, as the plan took it in. */
export type ReadingInPlan = { id: string; kind: string; body: unknown };

/** What goes into the school, in the order it is written. */
export type Batch = {
  planId: string;
  version: number;
  /** The school's rulebook: one line each, with where in Rahat it belongs and who it is for, and no word of who backs it. */
  rulebook: RuleLine[];
  /** The people the owner named for Finance, by name, as the version keeps them (decision 19). */
  finance: string[];
  /** The readings the team checked against the file, which the plan took in, oldest first. */
  readings: ReadingInPlan[];
};

export type BatchAnswer = { ok: true; batch: Batch } | { ok: false; why: string };

export const APPLY_WORDS = {
  noGoAhead: "No version of the plan carries the heads' go-ahead yet.",
  applied: (version: number) => `Version ${version} of the plan is already applied. Put it back first.`,
  cannotRead: (version: number) => `Version ${version} of the plan cannot be read, so it cannot be applied.`,
  changed: (version: number) =>
    `The case has changed since the heads gave their go-ahead on version ${version}: make a new version, check it, and record the go-ahead on it.`,
  notReady: (version: number) => `Version ${version} of the plan still has something keeping it from the heads.`,
  openChoices: (version: number) => `The heads still have a choice to make in version ${version}.`,
} as const;

/**
 * What applying the plan writes, or why nothing is applied. `remade` is the
 * case made into a plan now, with the owner's lines of the version carrying
 * the go-ahead (planLinesOf()), and `readings` the readings that plan took
 * in.
 */
export function batchFor(input: {
  plans: readonly PlanVersion[];
  applications: readonly Application[];
  remade: (version: SavedPlan) => { check: PlanCheck; readings: readonly ReadingInPlan[] };
}): BatchAnswer {
  const version = input.plans.find((p) => p.go_ahead_at !== null);
  if (!version) return { ok: false, why: APPLY_WORDS.noGoAhead };
  if (input.applications.some((a) => a.put_back_at === null)) {
    const standing = input.applications.find((a) => a.put_back_at === null)!;
    const of = input.plans.find((p) => p.id === standing.plan_id);
    return { ok: false, why: APPLY_WORDS.applied(of?.version_no ?? version.version_no) };
  }
  const saved = savedPlan(version.body);
  if (!saved) return { ok: false, why: APPLY_WORDS.cannotRead(version.version_no) };
  if (!saved.ready) return { ok: false, why: APPLY_WORDS.notReady(version.version_no) };
  if (saved.plan.choices.length > 0) return { ok: false, why: APPLY_WORDS.openChoices(version.version_no) };
  const { check, readings } = input.remade(saved);
  if (!samePlan(saved, planBody(check))) return { ok: false, why: APPLY_WORDS.changed(version.version_no) };
  return {
    ok: true,
    batch: {
      planId: version.id,
      version: version.version_no,
      rulebook: check.rulebook,
      finance: [...saved.plan.finance],
      readings: [...readings],
    },
  };
}

/** The owner's own lines a version keeps, which the plan is made again with. */
export function planLinesOf(saved: SavedPlan): { finance: string[]; access: string[] } {
  return { finance: [...saved.plan.finance], access: [...saved.plan.access] };
}

// ─── the count ──────────────────────────────────────────────────────────────

/** One thing counted: what the school's Rahat holds, and what the school's own list says, or null when no list of it was read. */
export type Tally = { inRahat: number; inList: number | null };

export type CountInput = {
  sections: Tally;
  staff: Tally;
  children: Tally;
  /** The Sections that have no Class teacher, by their names ("8-B"). */
  sectionsWithoutClassTeacher: readonly string[];
  /** Whether Finance is switched on, and who in it can sign in, by name. */
  finance: { on: boolean; canSignIn: readonly string[] };
};

/** What the count found, as the case keeps it (case_applications.counted). */
export type Counted = CountInput & {
  /** True when the school's Rahat matches its own lists, every Section has a Class teacher and Finance has someone who can sign in. */
  matches: boolean;
  /** What does not match, one plain line each, for the Rahat team. */
  lines: string[];
};

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** The count once the batch is in (section 5.5): code alone, never a model. */
export function countAfter(input: CountInput): Counted {
  const lines: string[] = [];
  const tally = (t: Tally, one: string, more: string, list: string) => {
    if (t.inList !== null && t.inRahat !== t.inList) {
      lines.push(`Rahat holds ${many(t.inRahat, one, more)}; the school's ${list} has ${t.inList}.`);
    }
  };
  tally(input.sections, "Section", "Sections", "student list");
  tally(input.staff, "member of staff", "staff", "staff list");
  tally(input.children, "child", "children", "student list");
  const without = [...input.sectionsWithoutClassTeacher];
  if (without.length > 0) {
    lines.push(
      without.length === 1
        ? `Section ${without[0]} has no Class teacher.`
        : `${without.length} Sections have no Class teacher: ${without.join(", ")}.`,
    );
  }
  if (!input.finance.on) lines.push("Finance is not switched on.");
  else if (input.finance.canSignIn.length === 0) lines.push("Nobody in Finance can sign in yet.");
  return {
    sections: { ...input.sections },
    staff: { ...input.staff },
    children: { ...input.children },
    sectionsWithoutClassTeacher: without,
    finance: { on: input.finance.on, canSignIn: [...input.finance.canSignIn] },
    matches: lines.length === 0,
    lines,
  };
}

/** How many people, Sections and children the school's own lists hold; null where no such list was read. */
export type ListTallies = { staff: number | null; sections: number | null; children: number | null };

/** The kinds of reading applying the plan does not set up yet, or not when the Rahat team leaves it, as the team calls them, in the plan's order. */
const BY_HAND: Readonly<Record<string, string>> = {
  timetable: "the timetable",
  report_card: "the report card",
  letterhead: "the letterhead",
  document: "the school's documents",
  salary_sheet: "the salary sheet's columns",
};
/** `timetable` is true when the Rahat team left the timetable to set up by hand; otherwise the plan put it in (./apply-timetable-db.ts). */
export function stillByHand(readings: readonly ReadingInPlan[], left: { timetable: boolean }): string[] {
  return Object.keys(BY_HAND)
    .filter((kind) => readings.some((r) => r.kind === kind) && (kind !== "timetable" || left.timetable))
    .map((kind) => BY_HAND[kind]!);
}

/**
 * batchFor() on a case as the plan's page reads it: the case made into a
 * plan again today with the version's own lines, and the readings it takes
 * in.
 */
export function batchForCase(c: PlanCase, plans: readonly PlanVersion[], applications: readonly Application[], today: string): BatchAnswer {
  return batchFor({
    plans,
    applications,
    remade: (saved) => ({
      check: planNow(c, today, planLinesOf(saved)),
      readings: readingsInPlan(c).map((r) => ({ id: r.id, kind: r.kind, body: r.body })),
    }),
  });
}
