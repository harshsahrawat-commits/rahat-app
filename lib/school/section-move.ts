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
 * WHEN. From today, for now, and never on the day the old place began (a
 * move starts after it) or after the session's last day. A move recorded
 * for a later day waits for two database changes (the coordinator's order,
 * 22 December 2026, after the review of #1541): the family's own pages must
 * show the Section the child is in today rather than the one they are
 * moving to, and a leaving recorded before the move's day must call the move
 * off. Until then MOVE_DAYS_AHEAD is 0. A move recorded ahead by other means
 * still shows on the record as "Moves to 6-A from Monday 7 December" for
 * everyone who opens it, because every member of staff reads places.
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
 * How far ahead a move may be recorded: none for now, so a move starts
 * today (see WHEN above). The owner's scene picks the day ("Mrs Gupta picks
 * 6-A and the day", the office release's A4), and later days come back with
 * the database change that makes them safe.
 */
export const MOVE_DAYS_AHEAD = 0;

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
 * moves a child whose attendance is already being marked today; while moves
 * start today only, that day is today. Null when no day is left (the
 * session has ended, or the place began today).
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

const PAGE = 1000;

/**
 * What the record shows about a move for this reader: a move recorded ahead
 * (for everyone), and the move form (for whoever places children in the
 * child's Section and at least one other Section of the Class this session).
 * `mayPlace` is whether the person holds pupils.place anywhere in the school
 * (can()); the Sections it reaches are asked of the database.
 */
export async function readSectionMove(
  supabase: Db,
  { schoolId, place, today, mayPlace }: { schoolId: string; place: PlaceToday | null; today: string; mayPlace: boolean },
): Promise<{ pending: PendingMove | null; move: SectionMove | null }> {
  if (!place) return { pending: null, move: null };

  if (place.valid_to !== null) {
    // Today's place ends: a move recorded ahead names the place that begins the next day.
    if (place.status !== "section_changed") return { pending: null, move: null };
    const next = readData(
      await supabase
        .from("enrollments")
        .select("valid_from, sections(name, class_levels(name, short_name))")
        .eq("school_id", schoolId)
        .eq("admission_id", place.admission_id)
        .eq("valid_from", addDays(place.valid_to, 1))
        .maybeSingle(),
    );
    return { pending: next?.sections ? { toLabel: labelOf(next.sections), firstDay: next.valid_from } : null, move: null };
  }

  if (!mayPlace || place.class_level_id === null) return { pending: null, move: null };
  const scope = new Set(readData(await supabase.rpc("sections_in_scope_list", { p_code: "pupils.place" })) ?? []);
  if (!scope.has(place.section_id)) return { pending: null, move: null };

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
  if (others.length === 0 || !endsOn) return { pending: null, move: null };
  const days = moveDays({ placeFrom: place.valid_from, sessionEnds: endsOn, today });
  if (!days) return { pending: null, move: null };

  // The children in each Section now, and their roll numbers, read a page at a time past the API's row limit.
  const rolls = new Map<string, (string | null)[]>();
  for (let from = 0; ; ) {
    const got =
      readData(
        await supabase
          .from("enrollments")
          .select("section_id, roll_no")
          .eq("school_id", schoolId)
          .in(
            "section_id",
            others.map((s) => s.id),
          )
          .is("valid_to", null)
          .order("id")
          .range(from, from + PAGE - 1),
      ) ?? [];
    if (got.length === 0) break;
    for (const r of got) rolls.set(r.section_id, [...(rolls.get(r.section_id) ?? []), r.roll_no]);
    from += got.length;
  }

  const targets: MoveTarget[] = others
    .map((s) => {
      const held = rolls.get(s.id) ?? [];
      return { id: s.id, label: labelOf(s), capacity: s.capacity, children: held.length, nextRoll: nextRollNo(held) };
    })
    .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
  const fromRow = sections.find((s) => s.id === place.section_id);
  return {
    pending: null,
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
