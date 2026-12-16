/**
 * Pattern lines put to a child's family (the memory page plan, DB4 and check
 * 8; Harsh's answer (b), 14 December 2026; docs/memory.md): the calls Rahat's
 * clock, the Class teacher's "Tell the parents?" card, the "Shouldn't have
 * gone" button and the family's lists make to the record of migration
 * 20261214070000.
 *
 * The database holds every rule: which kind goes directly (attendance) and
 * which through the Class teacher (marks falling), a direct send only while
 * the school's direct sending is open, a marks line only while every test
 * behind it is shared with families, one telling of a line in 30 days, only
 * the Class teacher asked sends, only the staff who read every record behind
 * a line mark it wrong, and a parent reads only what reached their own
 * children. These functions call it and put its refusals into a small set of
 * reasons the caller words.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import type { FoundPattern } from "./patterns";

type Db = SupabaseClient<Database>;
type Env = Record<string, string | undefined>;

/** What became of a line put to a family: offered to the Class teacher, sent, dropped by her, or lapsed. */
export type PatternTellingState = "offered" | "sent" | "dropped" | "lapsed";

/** Why the database refused, as a reason the caller words. */
export type PatternTellingRefusal =
  | "ended"
  | "recent"
  | "words"
  | "title"
  | "not_shared"
  | "no_family"
  | "no_class_teacher"
  | "not_offered"
  | "not_yours"
  | "decided"
  | "out_of_reach"
  | "not_marker"
  | "not_direct"
  | "fixed"
  | "try_again";

export type PatternTellingResult<T> = { ok: true; value: T } | { ok: false; refusal: PatternTellingRefusal };

const HINTS: Record<string, PatternTellingRefusal> = {
  pattern_telling_ended: "ended",
  pattern_telling_recent: "recent",
  pattern_telling_words: "words",
  pattern_telling_title: "title",
  pattern_telling_not_shared: "not_shared",
  pattern_telling_no_family: "no_family",
  pattern_telling_no_class_teacher: "no_class_teacher",
  pattern_telling_not_offered: "not_offered",
  pattern_telling_not_yours: "not_yours",
  pattern_telling_decided: "decided",
  pattern_telling_out_of_reach: "out_of_reach",
  pattern_telling_not_marker: "not_marker",
  pattern_telling_not_direct: "not_direct",
  pattern_telling_fixed: "fixed",
};

/** The database's refusal as a reason; anything else is logged and is "try again". */
export function patternTellingRefusalFor(error: { code?: string; hint?: string | null; message?: string }, where: string): PatternTellingRefusal {
  const known = error.hint ? HINTS[error.hint] : undefined;
  if (known) return known;
  if (error.code === "42501") return "not_yours";
  console.error(`[pattern-tellings] ${where} failed:`, error.code, error.message);
  return "try_again";
}

function refused<T>(error: { code?: string; hint?: string | null; message?: string }, where: string): PatternTellingResult<T> {
  return { ok: false, refusal: patternTellingRefusalFor(error, where) };
}

/**
 * Whether Rahat may tell a family a plain fact about attendance without
 * asking the Class teacher (TELL_PATTERNS_DIRECT). On unless it says "off",
 * because Harsh decided plain facts go directly (14 December 2026) and no
 * model judges them; "off" is the switch to put every line to the Class
 * teacher instead. One "Shouldn't have gone" stops it at that school whatever
 * this says.
 */
export function tellPatternsDirect(env: Env = process.env): boolean {
  return env.TELL_PATTERNS_DIRECT?.trim().toLowerCase() !== "off";
}

/** The facts as the record keeps them: an object, or none. */
const asFacts = (facts: Json): Record<string, unknown> =>
  (facts && typeof facts === "object" && !Array.isArray(facts) ? facts : {}) as Record<string, unknown>;

/** One open pattern line a family is still to be told, as Rahat's server lists it. */
export type PatternDue = {
  patternId: string;
  schoolId: string;
  studentId: string;
  kind: FoundPattern["kind"];
  facts: Record<string, unknown>;
  firstName: string;
  fullName: string;
};

/** For Rahat's server: before the night's list, withdraws questions put to someone no longer the Class teacher or about a test taken back. Answers how many. */
export async function tidyPatternTellings(service: Db): Promise<PatternTellingResult<number>> {
  const { data, error } = await service.rpc("pattern_tellings_tidy");
  if (error) return refused(error, "pattern_tellings_tidy");
  return { ok: true, value: typeof data === "number" ? data : 0 };
}

/** For Rahat's server: the open pattern lines families are still to be told about, oldest first. */
export async function readPatternsDue(service: Db, limit: number, send: boolean): Promise<PatternTellingResult<PatternDue[]>> {
  const { data, error } = await service.rpc("pattern_tellings_due", { p_limit: limit, p_send: send });
  if (error) return refused(error, "pattern_tellings_due");
  const rows = Array.isArray(data) ? data : [];
  return {
    ok: true,
    value: rows.map((r) => ({
      patternId: r.pattern_id,
      schoolId: r.school_id,
      studentId: r.student_id,
      kind: r.kind as FoundPattern["kind"],
      facts: asFacts(r.facts),
      firstName: r.first_name,
      fullName: r.full_name,
    })),
  };
}

/**
 * For Rahat's server: puts one pattern line to the child's family. `send`
 * asks for a direct send, which the database makes only for attendance and
 * only while the school's direct sending is open; otherwise the Class teacher
 * gets the card titled `title`. Answers the telling's id and what became of it.
 */
export async function recordPatternTelling(
  service: Db,
  patternId: string,
  words: string,
  send: boolean,
  title: string,
): Promise<PatternTellingResult<{ id: string; state: PatternTellingState }>> {
  const { data, error } = await service.rpc("pattern_telling_record", { p_pattern: patternId, p_words: words, p_send: send, p_title: title });
  if (error) return refused(error, "pattern_telling_record");
  const row = data?.[0];
  if (!row) return refused({ message: "pattern_telling_record answered no row" }, "pattern_telling_record");
  return { ok: true, value: { id: row.telling_id, state: row.telling_state as PatternTellingState } };
}

/** The Class teacher sends what Rahat put to her as "Tell the parents?", in her words. */
export async function sendPatternTelling(db: Db, tellingId: string, words: string): Promise<PatternTellingResult<null>> {
  const { error } = await db.rpc("send_pattern_telling", { p_telling: tellingId, p_words: words });
  if (error) return refused(error, "send_pattern_telling");
  return { ok: true, value: null };
}

/** The child's Class teacher or the admin, reading every record behind a line, marks what Rahat sent on its own "shouldn't have gone". */
export async function markPatternTellingWrong(db: Db, tellingId: string): Promise<PatternTellingResult<null>> {
  const { error } = await db.rpc("pattern_telling_should_not_have_gone", { p_telling: tellingId });
  if (error) return refused(error, "pattern_telling_should_not_have_gone");
  return { ok: true, value: null };
}

/** One pattern line a family was told about their child. */
export type PatternToldToFamily = {
  id: string;
  studentId: string;
  words: string;
  /** Rahat sent it on its own ("From Rahat, for 4-A's school team"), or the Class teacher did. */
  fromRahat: boolean;
  /** The Class teacher's name, when she sent it. */
  sentByName: string | null;
  /** The child's Section when it was sent; null if they had none. */
  sectionLabel: string | null;
  sentAt: string;
};

/** The pattern lines the signed-in parent was told about their own children at a school, newest first. A failed read throws. */
export async function readPatternsToldToFamily(db: Db, schoolId: string): Promise<PatternToldToFamily[]> {
  const rows = readData(await db.rpc("patterns_told_to_my_family", { s: schoolId })) ?? [];
  return rows
    .map((r) => ({
      id: r.telling_id,
      studentId: r.student_id,
      words: r.words,
      fromRahat: r.from_rahat,
      sentByName: r.sent_by_name,
      sectionLabel: r.section_label,
      sentAt: r.sent_at,
    }))
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt));
}
