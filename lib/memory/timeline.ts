/**
 * A child's story by date in words, for "What changed" on the child's page
 * (the memory plan, pull request 6). The database answers the events
 * (child_timeline, migration 20261031120000, last rewritten in 20261227200000): admitted, left, each place in
 * a Section and the day after it ended, each Class teacher from the day they
 * and the child overlapped, each day remarks were shared with the family,
 * and each note on record. This puts them into lines a teacher reads, one
 * per day and kind, newest first, as the database orders them.
 *
 * A move between Sections arrives as two events on one day (the old place
 * ended the day before; the new one starts): it reads as one line, "Moved
 * from 8-D to 8-B", and a Class teacher who starts with the place that day
 * joins it ("Class teacher: Ritu Sharma"). An admission that begins and ends
 * on one day says the leaving first.
 *
 * An admission says only what the school gave (#2030), as "First admission"
 * and certificates do: the database leaves out a Class Rahat filled in when it
 * loaded the school's list, and marks a day Rahat filled in (day_filled_in,
 * migration 20261227200000), which is said beside it.
 */

import { dayWithWeekday } from "@/lib/school/dates";

export type TimelineEvent = {
  happened_on: string;
  at: string | null;
  what: string;
  detail: string | null;
  ref_id: string | null;
  /** True on an admission whose day Rahat filled in itself; false, or absent, on everything else. */
  day_filled_in?: boolean;
};

/**
 * Said beside an admission whose day Rahat filled in. "First admission" puts
 * " (filled in by Rahat)" after the day itself; a line here names no day field,
 * so it says which part Rahat filled in.
 */
const DAY_FILLED_IN = " (day filled in by Rahat)";

export type TimelineLine = {
  /** A key that stays the same between reads of the same story. */
  key: string;
  /** The day as YYYY-MM-DD. */
  on: string;
  /** "Thursday, 3 September 2026". */
  when: string;
  what: string;
};

function words(e: TimelineEvent): string | null {
  const detail = e.detail?.trim() || null;
  switch (e.what) {
    case "admitted":
      return `${detail ? `Admitted to ${detail}` : "Admitted"}${e.day_filled_in ? DAY_FILLED_IN : ""}`;
    case "left":
      return detail ? `Left the school: ${detail}` : "Left the school";
    case "placed":
      return detail ? `Placed in ${detail}` : null;
    case "left_section":
      return detail ? `Left ${detail}` : null;
    case "class_teacher":
      return detail ? `Class teacher: ${detail}` : null;
    case "remarks_shared": {
      const n = Number(detail);
      return Number.isInteger(n) && n > 1 ? `${n} remarks shared with the family` : "A remark shared with the family";
    }
    case "note_on_record":
      return detail ? `${detail} put a note on the record` : "A note was put on the record";
    default:
      return null;
  }
}

/** The story's lines, newest first. An event Rahat has no words for is left out. */
export function timelineLines(events: readonly TimelineEvent[]): TimelineLine[] {
  const byDay = new Map<string, TimelineEvent[]>();
  for (const e of events) byDay.set(e.happened_on, [...(byDay.get(e.happened_on) ?? []), e]);

  const lines: TimelineLine[] = [];
  for (const [on, day] of byDay) {
    const when = dayWithWeekday(on) ?? on;
    const placed = day.filter((e) => e.what === "placed" && e.detail);
    const left = day.filter((e) => e.what === "left_section" && e.detail);
    const teachers = day.filter((e) => e.what === "class_teacher" && e.detail);
    const joined = new Set<TimelineEvent>();

    // A day's events carry no time, and the database lists "admitted" before
    // "left". When one admission begins and ends on the same day (very often
    // one taken back as entered in error), the leaving is that day's newest
    // line, so it is said first (#898). A child who left and was admitted
    // again that day keeps the database's order: those are two admissions.
    for (const e of day) {
      if (e.what !== "left" || !e.ref_id) continue;
      if (!day.some((a) => a.what === "admitted" && a.ref_id === e.ref_id)) continue;
      const what = words(e);
      if (!what) continue;
      lines.push({ key: `${on}:${e.what}:${e.ref_id}`, on, when, what });
      joined.add(e);
    }

    // One place starting: a move (when one ended that day) or a first place,
    // with that day's Class teacher beside it.
    if (placed.length === 1) {
      const to = placed[0]!;
      const from = left.length === 1 ? left[0]! : null;
      let line = from ? `Moved from ${from.detail} to ${to.detail}` : `Placed in ${to.detail}`;
      if (from) joined.add(from);
      if (teachers.length === 1) {
        line += `. Class teacher: ${teachers[0]!.detail}`;
        joined.add(teachers[0]!);
      }
      joined.add(to);
      lines.push({ key: `${on}:placed:${to.ref_id ?? ""}`, on, when, what: line });
    }

    for (const e of day) {
      if (joined.has(e)) continue;
      const what = words(e);
      if (what) lines.push({ key: `${on}:${e.what}:${e.ref_id ?? e.detail ?? ""}`, on, when, what });
    }
  }
  // Two events alike in every way on one day still get a key each.
  const seen = new Map<string, number>();
  return lines.map((line) => {
    const n = seen.get(line.key) ?? 0;
    seen.set(line.key, n + 1);
    return n === 0 ? line : { ...line, key: `${line.key}#${n}` };
  });
}
