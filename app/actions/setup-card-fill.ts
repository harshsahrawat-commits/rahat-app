"use server";

/**
 * A report card filled in for one child, for the admin to look at (the
 * documents' core, pull request 9, part 2; the owner's answer 2a of
 * 3 November 2026). Two reads, and nothing is written: the filled card is
 * never saved, issued or sent.
 *
 *  - cardChildSearch: children whose name holds what the admin typed, or
 *    whose admission number starts with it, each with the Section they are in
 *    today (the Students page's own search, app/[school]/students/read.ts).
 *  - cardRecordsFor: one child's records for a term, as the card prints them
 *    (lib/documents/card-records.ts). The page fills the draft with them in
 *    the browser (lib/documents/fill.ts), so unsaved changes show too.
 *  - childRecordsFor: one child's records as they stand today, for one of
 *    the school's documents that names a child but no term, such as a
 *    bonafide certificate ("Show Rahat your document").
 *  - schoolRecordsFor: the school's own records alone, for one of the
 *    school's documents that names no child, such as a circular.
 *
 * Each re-checks the admin and read through the admin's own sign-in, so the
 * database decides what comes back: every child's records, and only
 * published tests' marks.
 */

import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { documentsCopy } from "@/app/[school]/admin/documents/copy";
import type { Place } from "@/app/[school]/students/place";
import { searchChildren } from "@/app/[school]/students/read";
import { todayInIndia } from "@/lib/attendance/register";
import { readCardRecords, readChildRecords, readSchoolRecords } from "@/lib/documents/card-records";
import type { CardRecords } from "@/lib/documents/fill";
import { isHpcStage } from "@/lib/documents/hpc";
import type { AdminActor } from "@/lib/school/admin-action";
import { isUuid } from "@/lib/school/sessions";
import type { SetupResult } from "@/lib/school/setup-result";

type Refusal = Extract<SetupResult, { ok: false }>;

/** A child the search found: who they are and where they are today. */
export type CardChild = { id: string; name: string; admissionNo: string | null; where: string };
export type CardChildSearch = { ok: true; children: CardChild[]; more: boolean } | Refusal;
export type CardRecordsResult = { ok: true; records: CardRecords } | Refusal;

/** What a search needs: two letters at least, and no more than a name. */
const QUERY_MIN = 2;
const QUERY_MAX = 80;

/** A read that failed: logged, and said as a read, since this page saves nothing. */
function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-card-fill] ${where} failed:`, error);
  return { ok: false, error: documentsCopy().cards.fill.readFailed };
}

/** The admin, signed in, of the school this page belongs to. */
async function admin(slug: string): Promise<{ ok: true; actor: AdminActor } | Refusal> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return { ok: false, error: gate.error };
  const {
    data: { user },
  } = await gate.actor.supabase.auth.getUser();
  if (!user) return { ok: false, error: ADMIN_COPY.refusals.signIn };
  return { ok: true, actor: gate.actor };
}

/** Where a child is today, in a few words beside their name. */
function whereToday(place: Place): string {
  const where = documentsCopy().cards.fill.where;
  if (place.kind === "never") return where.never;
  if (place.kind === "in") return place.label;
  return place.kind === "joins" ? where.joins(place.label) : where.last(place.label);
}

/** Children to fill the card for, by name or admission number. */
export async function cardChildSearch(slug: string, input: { q: string }): Promise<CardChildSearch> {
  const q = String(input?.q ?? "").trim();
  if (q.length < QUERY_MIN || q.length > QUERY_MAX) return { ok: true, children: [], more: false };
  const a = await admin(slug);
  if (!a.ok) return a;
  try {
    const found = await searchChildren(a.actor, q, todayInIndia());
    return {
      ok: true,
      children: found.children.map((c) => ({ id: c.id, name: c.name, admissionNo: c.admissionNo, where: whereToday(c.place) })),
      more: found.more,
    };
  } catch (error) {
    return failed("searching children", error);
  }
}

/**
 * One child's records for a term, for the card filled in on the admin's page.
 * On a stage's report card, its grades are that stage's, whichever child is
 * chosen (#512); one of the school's own documents prints those of the stage
 * the child's Class prints.
 */
export async function cardRecordsFor(slug: string, input: { studentId: string; termId: string; stage?: unknown }): Promise<CardRecordsResult> {
  const words = documentsCopy().cards.fill;
  if (!isUuid(input?.studentId) || !isUuid(input?.termId)) return { ok: false, error: words.notFound };
  const a = await admin(slug);
  if (!a.ok) return a;
  try {
    const records = await readCardRecords(a.actor.supabase, a.actor.schoolId, {
      studentId: input.studentId.toLowerCase(),
      termId: input.termId.toLowerCase(),
      today: todayInIndia(),
      ...(isHpcStage(input.stage) ? { stage: input.stage } : {}),
    });
    return records ? { ok: true, records } : { ok: false, error: words.noPlace };
  } catch (error) {
    return failed("reading the child's records", error);
  }
}

/** One child's records as they stand today, for one of the school's documents that names a child but no term. */
export async function childRecordsFor(slug: string, input: { studentId: string }): Promise<CardRecordsResult> {
  const words = documentsCopy().schoolDocuments.editor.fill;
  if (!isUuid(input?.studentId)) return { ok: false, error: words.notFound };
  const a = await admin(slug);
  if (!a.ok) return a;
  try {
    const records = await readChildRecords(a.actor.supabase, a.actor.schoolId, { studentId: input.studentId.toLowerCase(), today: todayInIndia() });
    return records ? { ok: true, records } : { ok: false, error: words.noPlace };
  } catch (error) {
    return failed("reading the child's records", error);
  }
}

/** The school's own records (its name, the current session, its principal, today), for a page that names no child. */
export async function schoolRecordsFor(slug: string): Promise<CardRecordsResult> {
  const a = await admin(slug);
  if (!a.ok) return a;
  try {
    return { ok: true, records: await readSchoolRecords(a.actor.supabase, a.actor.schoolId, todayInIndia()) };
  } catch (error) {
    return failed("reading the school's records", error);
  }
}
