/**
 * Moving a child to another Section of their Class in the middle of the year
 * (docs/build-plan.md, 4.1; the office release's A4): on the child's record,
 * whoever places children in those Sections picks the new Section, the first
 * day there and, if they like, a roll number. move_student() (migration
 * 20261001120000) does the rest as the person: the old place ends the day
 * before, marked as a Section change, the new one begins, the ledger records
 * it, and the child's groups follow (#1001, migration 20261216220000).
 *
 * WHO. Whoever holds pupils.place for both Sections: the teacher the admin
 * gave the Section allotment job for the Class, the admin for the whole
 * school, or anyone the admin gave the tick (the owner, 3 October 2026;
 * audit F-172 (a)). The office does not by default: admitting a child places
 * them once, and the table rule on places refuses the office a second place
 * (enrollments_insert, migration 20261003230000). The screen asks the same
 * rule the database enforces, sections_in_scope('pupils.place'), so it offers
 * only Sections the person may place children in.
 *
 * WHEN. From today up to MOVE_DAYS_AHEAD days ahead, never on the day the
 * old place began (a move starts after it) or after the session's last day.
 * A move from today is made at once. A move for a later day is a plan
 * (plan_section_move(), migration 20261222215000): nothing about the child's
 * place changes before the day, so the family's pages show the Section the
 * child is in, and Rahat makes the move at five past midnight in India on its
 * day, checking again then. While a plan waits, the record says "Moves to 6-A
 * from Monday 7 December" to every member of staff, with any reason Rahat
 * could not make it yet, and whoever could plan it may call it off instead of
 * planning another. A plan Rahat called off says why for 30 days.
 *
 * The rules are pure; the one read goes through the signed-in person's own
 * client, so row-level security decides what comes back. A failed read
 * throws (readData) rather than hide the part.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { suggestSection, nextRollNo, type SectionSeats } from "@/lib/admissions/sections";
import { addDays } from "@/lib/calendar/days";
import { isValidISODate } from "@/lib/dates";
import { sectionLabel } from "@/lib/school/labels";
import { isUuid } from "@/lib/school/sessions";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { FIELD_LIMITS } from "@/lib/text-input";

type Db = SupabaseClient<Database>;

/**
 * How far ahead a move may be planned. The owner's scene picks the day ("Mrs
 * Gupta picks 6-A and the day", the office release's A4); sixty days covers
 * a move planned at the end of one term for the start of the next.
 */
export const MOVE_DAYS_AHEAD = 60;

/** How long the record keeps saying that Rahat called a plan off, as every "For your information" item stays. */
export const CALLED_OFF_SHOWN_DAYS = 30;

/** A Section the child can move to: its seats, as the admit page shows them, and the next roll number there. */
export type MoveTarget = SectionSeats & { nextRoll: string };

/** What the person may do on the record: move the child from today's Section to one of these, between these days. */
export type SectionMove = {
  /** The child's place today, which the move ends. */
  placeId: string;
  fromLabel: string;
  targets: MoveTarget[];
  /** The Section to offer first: the only one, or null so the person chooses. */
  preselected: string | null;
  /** The Section with the most free seats, said beside the choice. */
  suggested: string | null;
  earliest: string;
  latest: string;
  /** The first day the form starts with. */
  firstDay: string;
};

/** A move already recorded for a later day: the child is in the old Section until the day before. */
export type PendingMove = { toLabel: string; firstDay: string };

/**
 * A move planned for a later day that waits for its day (section_move_plans):
 * the record says it to every member of staff, with the database's reason if a
 * run could not make it yet, and offers "Call off" to whoever could plan it.
 */
export type PlannedMove = {
  id: string;
  toLabel: string;
  firstDay: string;
  /** The database's last refusal (a hint such as "place_would_strand_attendance"), once a run could not make the move. */
  refusal: string | null;
  mayCallOff: boolean;
};

/** A plan Rahat or a person called off, said on the record for CALLED_OFF_SHOWN_DAYS days after. */
export type CalledOffMove = { toLabel: string; firstDay: string; reason: string };

/** What the record shows about moving the child. */
export type MoveOnRecord = { pending: PendingMove | null; plan: PlannedMove | null; calledOff: CalledOffMove | null; move: SectionMove | null };

/** The child's place today, as the record page reads it. */
export type PlaceToday = {
  id: string;
  admission_id: string;
  section_id: string;
  session_id: string;
  valid_from: string;
  valid_to: string | null;
  status: string;
  class_level_id: string | null;
};

/**
 * The days a move may start on: from today, and after the day the place
 * began; up to MOVE_DAYS_AHEAD days ahead, and no later than the session's
 * last day. The form starts on tomorrow when it may, so one press never
 * moves a child whose attendance is already being marked today. Null when no
 * day is left (the session has ended, or the place began today).
 */
export function moveDays(input: { placeFrom: string; sessionEnds: string; today: string }): { earliest: string; latest: string; firstDay: string } | null {
  const { placeFrom, sessionEnds, today } = input;
  const afterPlace = addDays(placeFrom, 1);
  const earliest = afterPlace > today ? afterPlace : today;
  const ahead = addDays(today, MOVE_DAYS_AHEAD);
  const latest = sessionEnds < ahead ? sessionEnds : ahead;
  if (earliest > latest) return null;
  const tomorrow = addDays(today, 1);
  const firstDay = tomorrow < earliest ? earliest : tomorrow > latest ? latest : tomorrow;
  return { earliest, latest, firstDay };
}

export type MoveProblem = "day" | "past" | "ahead" | "section" | "rollTooLong";

/** The roll number as the database keeps it (enrollments_roll_no_check): trimmed, or null when left empty. */
export function cleanRollNo(rollNo: unknown): string | null {
  if (typeof rollNo !== "string") return null;
  const tidy = rollNo.trim();
  return tidy === "" ? null : tidy;
}

/**
 * What is wrong with a move before anything is sent: a first day that is not
 * a real calendar day, one in the past or further ahead than MOVE_DAYS_AHEAD,
 * no Section, or a roll number too long to keep. The database checks the rest
 * (the session's last day, the day the place began, the Section's Class).
 */
export function moveProblem(input: { firstDay: unknown; toSectionId: unknown; rollNo: unknown }, today: string): MoveProblem | null {
  if (typeof input.firstDay !== "string" || !isValidISODate(input.firstDay)) return "day";
  if (input.firstDay < today) return "past";
  if (input.firstDay > addDays(today, MOVE_DAYS_AHEAD)) return "ahead";
  if (!isUuid(input.toSectionId)) return "section";
  const roll = cleanRollNo(input.rollNo);
  if (roll !== null && [...roll].length > FIELD_LIMITS.rollNo) return "rollTooLong";
  return null;
}

/** A Section's label from its row, as every staff page writes it ("6-A"). */
function labelOf(row: { name: string | null; class_levels: { name: string; short_name: string } | null }): string {
  return row.class_levels ? sectionLabel({ name: row.class_levels.name, shortName: row.class_levels.short_name }, row.name) : (row.name ?? "");
}

/**
 * The reason to say under a called-off plan. That the child is leaving is shown only to whoever may read the
 * child's admission (student_admissions_read); everyone else is told only that the move was called off.
 */
export function calledOffReason(reason: string, readsLeaving: boolean): string {
  return reason === "left" && !readsLeaving ? "" : reason;
}

const PAGE = 1000;

/**
 * What the record shows about a move for this reader: a move recorded ahead
 * or a plan waiting for its day (for everyone), a plan called off in the last
 * CALLED_OFF_SHOWN_DAYS days, and the move form (for whoever places children
 * in the child's Section and at least one other Section of the Class this
 * session, while no plan waits). `mayPlace` is whether the person holds
 * pupils.place anywhere in the school (can()); the Sections it reaches are
 * asked of the database, which decides who may plan or call off the same way.
 */
export async function readSectionMove(
  supabase: Db,
  { schoolId, studentId, place, today, mayPlace }: { schoolId: string; studentId: string; place: PlaceToday | null; today: string; mayPlace: boolean },
): Promise<MoveOnRecord> {
  const none: MoveOnRecord = { pending: null, plan: null, calledOff: null, move: null };
  // The child's plans: the one waiting, and the latest called off lately. Every member of staff reads them.
  const plans =
    readData(
      await supabase
        .from("section_move_plans")
        .select(
          "id, from_section_id, to_section_id, first_day, status, reason, last_refusal, settled_at, to:sections!section_move_plans_to_section_id_school_id_fkey(name, class_levels(name, short_name))",
        )
        .eq("school_id", schoolId)
        .eq("student_id", studentId)
        .or(`status.eq.waiting,and(status.eq.called_off,settled_at.gte.${addDays(today, -CALLED_OFF_SHOWN_DAYS)}T00:00:00+05:30)`)
        .order("planned_at", { ascending: false }),
    ) ?? [];
  const waiting = plans.find((p) => p.status === "waiting") ?? null;
  const off = plans.find((p) => p.status === "called_off") ?? null;
  // A newer plan, or a later move, leaves the called-off one behind. The child is then in another Section than the plan
  // moved them from (even on the day of the call-off), or in a place that began after that day. A plan called off
  // because of such a change, or because the year ended, is said from the new place.
  const movedSince =
    place !== null &&
    off !== null &&
    ((off.reason !== "place_changed" && off.reason !== "year_ended" && off.from_section_id !== place.section_id) ||
      Date.parse(off.settled_at ?? "") < Date.parse(`${place.valid_from}T00:00:00+05:30`));
  const outdated = waiting !== null || movedSince;
  const calledOff: CalledOffMove | null = off && !outdated ? { toLabel: off.to ? labelOf(off.to) : "", firstDay: off.first_day, reason: off.reason ?? "" } : null;
  // With no place today, or one with a last day (a leaving recorded), only what was called off is said.
  if (!place) return { ...none, calledOff };

  if (place.valid_to !== null) {
    // Today's place ends: a move recorded ahead names the place that begins the next day.
    if (place.status !== "section_changed") return { ...none, calledOff };
    const next = readData(
      await supabase
        .from("enrollments")
        .select("valid_from, sections(name, class_levels(name, short_name))")
        .eq("school_id", schoolId)
        .eq("admission_id", place.admission_id)
        .eq("valid_from", addDays(place.valid_to, 1))
        .maybeSingle(),
    );
    return { ...none, pending: next?.sections ? { toLabel: labelOf(next.sections), firstDay: next.valid_from } : null };
  }

  const scope = mayPlace ? new Set(readData(await supabase.rpc("sections_in_scope_list", { p_code: "pupils.place" })) ?? []) : new Set<string>();
  if (waiting) {
    // Whoever could plan this move may call it off: the database asks the same of call_off_section_move().
    const mayCallOff = scope.has(waiting.from_section_id) && waiting.to_section_id !== null && scope.has(waiting.to_section_id);
    return {
      ...none,
      plan: { id: waiting.id, toLabel: waiting.to ? labelOf(waiting.to) : "", firstDay: waiting.first_day, refusal: waiting.last_refusal, mayCallOff },
    };
  }

  if (!mayPlace || place.class_level_id === null || !scope.has(place.section_id)) return { ...none, calledOff };

  const [sectionRows, session] = await Promise.all([
    supabase
      .from("sections")
      .select("id, name, capacity, class_levels(name, short_name)")
      .eq("school_id", schoolId)
      .eq("session_id", place.session_id)
      .eq("class_level_id", place.class_level_id),
    supabase.from("academic_sessions").select("ends_on").eq("school_id", schoolId).eq("id", place.session_id).maybeSingle(),
  ]);
  const sections = readData(sectionRows) ?? [];
  const others = sections.filter((s) => s.id !== place.section_id && scope.has(s.id));
  const endsOn = readData(session)?.ends_on;
  if (others.length === 0 || !endsOn) return { ...none, calledOff };
  const days = moveDays({ placeFrom: place.valid_from, sessionEnds: endsOn, today });
  if (!days) return { ...none, calledOff };

  // The children in each Section now, and their roll numbers, read a page at a time past the API's row limit,
  // and the children planned to join it, whose seats and roll numbers are spoken for.
  const rolls = new Map<string, (string | null)[]>();
  const add = (section: string, roll: string | null) => rolls.set(section, [...(rolls.get(section) ?? []), roll]);
  const targetIds = others.map((s) => s.id);
  for (let from = 0; ; ) {
    const got =
      readData(
        await supabase
          .from("enrollments")
          .select("section_id, roll_no")
          .eq("school_id", schoolId)
          .in("section_id", targetIds)
          .is("valid_to", null)
          .order("id")
          .range(from, from + PAGE - 1),
      ) ?? [];
    if (got.length === 0) break;
    for (const r of got) add(r.section_id, r.roll_no);
    from += got.length;
  }
  const joining =
    readData(
      await supabase.from("section_move_plans").select("to_section_id, roll_no").eq("school_id", schoolId).eq("status", "waiting").in("to_section_id", targetIds),
    ) ?? [];
  for (const r of joining) if (r.to_section_id) add(r.to_section_id, r.roll_no);

  const targets: MoveTarget[] = others
    .map((s) => {
      const held = rolls.get(s.id) ?? [];
      return { id: s.id, label: labelOf(s), capacity: s.capacity, children: held.length, nextRoll: nextRollNo(held) };
    })
    .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
  const fromRow = sections.find((s) => s.id === place.section_id);
  return {
    ...none,
    calledOff,
    move: {
      placeId: place.id,
      fromLabel: fromRow ? labelOf(fromRow) : "",
      targets,
      preselected: targets.length === 1 ? targets[0]!.id : null,
      suggested: targets.length > 1 ? suggestSection(targets) : null,
      ...days,
    },
  };
}

/**
 * What a move does to the child's groups, as the form shows it before
 * "Confirm move" (the office release's A4, approved by the owner on 2
 * December 2026: "Rahat shows which of Rohan's groups end and which begin").
 * move_preview() (migration 20261222215000) makes the move and puts it back,
 * so the lists are the database's own answer; the screen only names them.
 */
export type MovePreview = {
  /** The groups the child leaves the day before the first day ("Hindi, 6-B"). */
  ends: string[];
  /**
   * The groups the child joins ("Hindi, 6-A"), each with the day they are in it
   * from: the first day, or later for a group the child was ticked into from a
   * later day, which the move follows into the new Section's.
   */
  begins: { label: string; from: string }[];
  /** Subjects the child keeps with no group in the new Section yet, for the office to give one ("Sanskrit"). */
  withoutGroup: string[];
};

/** move_preview()'s answer, checked: the groups that end, those that begin with their day, the subjects left with no group; null for anything else. */
export function previewIds(raw: unknown): { ends: string[]; begins: { group: string; from: string }[]; withoutGroup: string[] } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const ids = (v: unknown) => (Array.isArray(v) && v.every(isUuid) ? (v as string[]) : null);
  const ends = ids(r.ends);
  const withoutGroup = ids(r.without_group);
  const begins =
    Array.isArray(r.begins) &&
    r.begins.every((b) => b && typeof b === "object" && isUuid((b as { group?: unknown }).group) && isValidISODate(String((b as { from?: unknown }).from)))
      ? (r.begins as { group: string; from: string }[]).map((b) => ({ group: b.group, from: b.from }))
      : null;
  return ends && begins && withoutGroup ? { ends, begins, withoutGroup } : null;
}

/** "A", "A and B", "A, B and C". */
export function andList(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * A group's name in the preview, as the marks pages write it: a whole-Section
 * group by its subject and Section ("Hindi, 6-A"), a group the admin named by
 * its name, with its Sections after it unless the name already holds one
 * ("Maths Olympiad 6-A", "Sanskrit, 6-A and 6-B"), so a child leaving 6-B's
 * Sanskrit for 6-A's reads as two different groups.
 */
export function groupLabel(g: { kind: string; name: string | null; subject: string; sections: readonly string[] }): string {
  const sections = [...g.sections].sort(labelOrder);
  const where = andList(sections);
  const own = g.kind === "custom" ? g.name?.trim() || null : null;
  if (own) {
    const said = sections.some((s) => new RegExp(`(^|\\W)${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|\\W)`).test(own));
    return said || !where ? own : `${own}, ${where}`;
  }
  return where ? `${g.subject}, ${where}` : g.subject;
}

/** The order a list of names reads best in: by name, numbers in their order ("9-A" before "10-A"). */
export function labelOrder(a: string, b: string): number {
  return a.localeCompare(b, "en", { numeric: true });
}

/** Labels in the order a list reads best. */
export function byLabel(labels: readonly string[]): string[] {
  return [...labels].sort(labelOrder);
}
