/**
 * Abilities given to staff, each with the last day it really has (#1741): one
 * given for a Section of a year the school has moved on from ended with that
 * year, though its row carries no such day (ability-days.ts says why). For the
 * two places that show the admin what someone holds: the person's page in
 * School set-up and Rahat's answer about them.
 */

import { readData } from "@/lib/supabase/read-guard";
import type { createClient } from "@/lib/supabase/server";
import { abilityLastDay } from "./ability-days";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** `year`: the name of its Section's session when that is not the one the school works in, or "3-A" would read as this year's. */
export async function withLastDays<T extends { given: boolean; section_id: string | null; valid_to: string | null }>(
  db: ServerSupabase,
  schoolId: string,
  today: string,
  rows: readonly T[],
): Promise<(T & { year: string | null })[]> {
  const sectionIds = [...new Set(rows.flatMap((r) => (r.section_id ? [r.section_id] : [])))];
  if (sectionIds.length === 0) return rows.map((r) => ({ ...r, year: null }));
  const [sections, sessions, school] = await Promise.all([
    db.from("sections").select("id, session_id").eq("school_id", schoolId).in("id", sectionIds),
    db.from("academic_sessions").select("id, name, starts_on, ends_on").eq("school_id", schoolId),
    db.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle(),
  ]);
  const years = new Map((readData(sessions) ?? []).map((y) => [y.id, { id: y.id, name: y.name, startsOn: y.starts_on, endsOn: y.ends_on }] as const));
  const sessionOf = new Map((readData(sections) ?? []).map((x) => [x.id, x.session_id] as const));
  const current = years.get(readData(school)?.current_session_id ?? "") ?? null;
  return rows.map((r) => {
    const year = years.get(sessionOf.get(r.section_id ?? "") ?? "") ?? null;
    return {
      ...r,
      valid_to: abilityLastDay({ given: r.given, to: r.valid_to }, year, current?.startsOn ?? null, today),
      year: year && year.id !== current?.id ? year.name : null,
    };
  });
}

/** Begun only after its Section's year was over: it ended when the next session started, and its two days would read backwards. */
export const endedWithYear = (from: string, to: string | null) => to !== null && to < from;
