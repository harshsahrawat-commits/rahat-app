/**
 * Each Section's week in a line, Class by Class: how many of its periods are
 * set, for the Timetable page of School set-up and the Timetable in Charge's
 * own Timetable page (docs/timetable.md), which shows only their Sections.
 */

import { filledSlots, showsSaturday, type LessonRow } from "@/lib/timetable/week";
import type { SectionWithLabel } from "../structure-reads";
import { saturdaysOf, type SaturdayRow } from "./read";

type Lesson = Pick<LessonRow, "period_id" | "weekday" | "teaching_group_id">;

export type ClassWeeks = { id: string; name: string; sections: { id: string; label: string; filled: number; total: number }[] }[];

export function sectionsByClass(input: {
  sections: readonly SectionWithLabel[];
  groupSections: readonly { teaching_group_id: string; section_id: string }[];
  lessons: readonly Lesson[];
  periods: number;
  saturdayRows: readonly SaturdayRow[];
  /** Only these Sections (the Timetable in Charge's); every Section when absent. */
  only?: ReadonlySet<string>;
}): ClassWeeks {
  // Each Section's lessons: those of the groups that draw from it.
  const groupsOf = new Map<string, string[]>();
  for (const gs of input.groupSections) {
    const list = groupsOf.get(gs.section_id);
    if (list) list.push(gs.teaching_group_id);
    else groupsOf.set(gs.section_id, [gs.teaching_group_id]);
  }
  const byClass: ClassWeeks = [];
  for (const s of input.sections) {
    if (input.only && !input.only.has(s.id)) continue;
    const groups = new Set(groupsOf.get(s.id) ?? []);
    const mine = input.lessons.filter((l) => groups.has(l.teaching_group_id));
    const days = showsSaturday(saturdaysOf(input.saturdayRows, s.classLevelId), mine) ? 6 : 5;
    const entry = { id: s.id, label: s.label, filled: filledSlots(mine), total: input.periods * days };
    const klass = byClass.at(-1);
    if (klass && klass.id === s.classLevelId) klass.sections.push(entry);
    else byClass.push({ id: s.classLevelId, name: s.className, sections: [entry] });
  }
  return byClass;
}
