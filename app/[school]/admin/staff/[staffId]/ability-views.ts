/**
 * One person's abilities in words, as their page in School set-up lists them:
 * what, given or taken away, where, and from when until when. The days are the
 * ones the database goes by, not the row's own: an ability given for a Section
 * of last year ended with that year (#1741, lib/permissions/ability-read.ts).
 */

import { withLastDays } from "@/lib/permissions/ability-read";
import type { createClient } from "@/lib/supabase/server";
import type { StaffCopy } from "../copy";
import { sectionNames as readSectionNames } from "./leaving-read";
import type { AbilityView } from "./PersonManager";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type AbilityRow = {
  id: string;
  code: string;
  given: boolean;
  scope: string;
  class_level_ids: string[] | null;
  section_id: string | null;
  valid_from: string;
  valid_to: string | null;
};

export async function readAbilityViews(
  supabase: ServerSupabase,
  schoolId: string,
  today: string,
  rows: readonly AbilityRow[],
  words: {
    copy: StaffCopy;
    sentence: (code: string) => string;
    classNames: ReadonlyMap<string, string>;
    /** This session's Sections; those of another year are read here. */
    sectionNames: ReadonlyMap<string, string>;
    /** Why one does nothing today, when a place in the Office outweighs it. */
    outweighed: (a: { code: string; given: boolean }) => string | undefined;
  },
): Promise<AbilityView[]> {
  const { abilities } = words.copy;
  const held = await withLastDays(supabase, schoolId, today, rows);
  const others = held.flatMap((a) => (a.section_id && !words.sectionNames.has(a.section_id) ? [a.section_id] : []));
  const sectionNames = new Map([...words.sectionNames, ...(await readSectionNames(supabase, schoolId, [...new Set(others)]))]);
  return held.map((a, i) => ({
    id: a.id,
    what: words.sentence(a.code),
    given: a.given,
    where:
      a.scope === "school"
        ? abilities.schoolWide
        : a.scope === "classes"
          ? abilities.inClasses((a.class_level_ids ?? []).map((id) => words.classNames.get(id) ?? "").filter(Boolean).join(", "))
          : abilities.inSection(a.section_id ? (sectionNames.get(a.section_id) ?? "") : "", a.year),
    from: a.valid_from,
    to: a.valid_to,
    // One whose own last day is set only moves earlier, and never into a day already past (#1977).
    ...(rows[i]!.valid_to !== null && today > a.valid_from ? { endFrom: today } : {}),
    note: words.outweighed(a),
    ended: a.endedWithYear && a.year ? abilities.endedWith(a.year) : null,
  }));
}
