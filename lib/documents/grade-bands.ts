/**
 * A school's own grade bands on its report cards (#512; migration
 * 20261222090000): one list for each stage's card, highest first, each grade
 * from the lowest whole percentage that earns it. A stage the school never
 * changed prints CBSE's eight (card-marks.ts, the owner's answer 4a of
 * 3 November 2026). Schools grade differently, and a school's way of grading
 * is asked in its onboarding week (the owner, 5 December 2026, audit F-122);
 * the admin keeps it current on each stage's report-card page in School
 * set-up › Documents.
 *
 * checkGradeBands() holds the same rules as the database's grade_bands_ok(),
 * so the page says what is wrong before anything is sent, and the database
 * still refuses anything else. readSchoolGrades() reads the school's bands
 * through the caller's own sign-in (the school's staff read
 * document_settings); a failed read throws, so a card is never printed on
 * CBSE's bands because the school's could not be read.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { CBSE_BANDS, type GradeBand } from "./card-marks";
import { HPC_STAGES, type HpcStage } from "./hpc";

type Db = SupabaseClient<Database>;

/** How many bands a stage has, and how long a grade may be (grade_bands_ok() in the database). */
export const GRADE_LIMITS = { fewest: 2, most: 12, length: 24 } as const;

/** What is wrong with a list of bands, for the page to say in words. */
export type GradeBandsProblem = "count" | "grade" | "repeated" | "from" | "order" | "last";

export type GradeBandsCheck = { ok: true; bands: GradeBand[] } | { ok: false; problem: GradeBandsProblem; row: number | null };

/**
 * A list of bands as the admin typed it, checked: each grade trimmed, each
 * "from" a whole percentage from 0 to 100, highest first, no grade twice
 * (whatever its capitals), the last from 0. `row` names the first band at
 * fault, counted from 0.
 */
export function checkGradeBands(input: unknown): GradeBandsCheck {
  if (!Array.isArray(input) || input.length < GRADE_LIMITS.fewest || input.length > GRADE_LIMITS.most) {
    return { ok: false, problem: "count", row: null };
  }
  const bands: GradeBand[] = [];
  const seen = new Set<string>();
  let last = 101;
  for (let row = 0; row < input.length; row++) {
    const band = input[row] as { grade?: unknown; from?: unknown } | null;
    // Spaces at either end go, as the database's btrim() takes them; the length is counted in
    // characters, as its char_length() does, so a grade in Devanagari or an emoji counts the same here.
    const grade = typeof band?.grade === "string" ? band.grade.replace(/^ +| +$/g, "") : "";
    const length = [...grade].length;
    if (length < 1 || length > GRADE_LIMITS.length || /[\u0000-\u001f\u007f]/.test(grade)) {
      return { ok: false, problem: "grade", row };
    }
    if (seen.has(grade.toLowerCase())) return { ok: false, problem: "repeated", row };
    const raw = typeof band?.from === "string" ? band.from.trim() : band?.from;
    const from = typeof raw === "number" ? raw : typeof raw === "string" && /^\d{1,3}$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isInteger(from) || from < 0 || from > 100) return { ok: false, problem: "from", row };
    if (from >= last) return { ok: false, problem: "order", row };
    seen.add(grade.toLowerCase());
    bands.push({ grade, from });
    last = from;
  }
  if (last !== 0) return { ok: false, problem: "last", row: input.length - 1 };
  return { ok: true, bands };
}

/** Whether these bands are CBSE's eight, grade for grade. */
export function isCbse(bands: readonly GradeBand[]): boolean {
  return bands.length === CBSE_BANDS.length && bands.every((b, i) => b.grade === CBSE_BANDS[i].grade && b.from === CBSE_BANDS[i].from);
}

/** Each stage's bands, and whether they are the school's own or CBSE's. */
export type SchoolGrades = Record<HpcStage, { bands: readonly GradeBand[]; own: boolean }>;

/** Every stage on CBSE's eight, for a school that changed none. */
export function cbseEverywhere(): SchoolGrades {
  return Object.fromEntries(HPC_STAGES.map((s) => [s, { bands: CBSE_BANDS, own: false }])) as SchoolGrades;
}

/**
 * The school's grades from document_settings.grade_bands. The database's
 * check keeps the column sound; anything else is an error, never a card
 * quietly printed on CBSE's bands.
 */
export function gradesFromSettings(stored: unknown): SchoolGrades {
  const grades = cbseEverywhere();
  if (stored === null || stored === undefined) return grades;
  if (typeof stored !== "object" || Array.isArray(stored)) throw new Error("A school's grade bands are not an object.");
  for (const [stage, list] of Object.entries(stored as Record<string, unknown>)) {
    if (!(HPC_STAGES as readonly string[]).includes(stage)) throw new Error(`A school's grade bands name no stage: ${stage}.`);
    const checked = checkGradeBands(list);
    if (!checked.ok) throw new Error(`A school's grade bands for the ${stage} stage are not sound (${checked.problem}).`);
    grades[stage as HpcStage] = { bands: checked.bands, own: true };
  }
  return grades;
}

/** The school's grades, as its staff read them. A school with no settings yet prints CBSE's bands everywhere. */
export async function readSchoolGrades(db: Db, schoolId: string): Promise<SchoolGrades> {
  const row = readData(await db.from("document_settings").select("grade_bands").eq("school_id", schoolId).maybeSingle());
  return gradesFromSettings(row?.grade_bands ?? null);
}

/** The bands a card of this stage prints; CBSE's for a Class off the usual list, which has no stage. */
export function bandsFor(grades: SchoolGrades, stage: HpcStage | null): readonly GradeBand[] {
  return stage ? grades[stage].bands : CBSE_BANDS;
}
