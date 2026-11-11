/**
 * Who was told about a note on record (memory's idea B; decision 22, the
 * owner's answer 6a of 9 November 2026; docs/memory.md, section 8): the calls
 * the "Tell the parent?" card, the family's list and Rahat's clock make to the
 * record of migration 20261111040000.
 *
 * The database holds every rule: a direct send goes only when the server asks
 * and the school's direct sending is open, a counsellor's note is never
 * offered, a family is told about a note once, only the writer sends what was
 * offered, only the staff who may read the note mark a direct send wrong, and
 * a parent reads only what reached their own children. These functions call
 * it, put its refusals into a small set of reasons the caller words, and turn
 * the judgement of ./tell-parent.ts into a record.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import type { NoteVerdict, TellResult } from "./tell-parent";

type Db = SupabaseClient<Database>;

/** Rahat's judgement as the record keeps it: ./tell-parent.ts's outcome, or that the checks failed. */
export type TellingVerdict = "direct" | "writer" | "never" | "failed";

/** What became of a telling: held back, offered to the writer, sent, dropped by the writer, or lapsed. */
export type TellingState = "held" | "offered" | "sent" | "dropped" | "lapsed";

/** Why the database refused, as a reason the caller words. */
export type TellingRefusal =
  | "about"
  | "replaced"
  | "verdict"
  | "checked_by"
  | "words"
  | "counsellor"
  | "already_told"
  | "not_offered"
  | "not_yours"
  | "decided"
  | "note_gone"
  | "out_of_reach"
  | "not_direct"
  | "try_again";

export type TellingResult<T> = { ok: true; value: T } | { ok: false; refusal: TellingRefusal };

const HINTS: Record<string, TellingRefusal> = {
  telling_about: "about",
  telling_replaced: "replaced",
  telling_verdict: "verdict",
  telling_checked_by: "checked_by",
  telling_words: "words",
  telling_counsellor: "counsellor",
  telling_already_told: "already_told",
  telling_not_offered: "not_offered",
  telling_not_yours: "not_yours",
  telling_decided: "decided",
  telling_note_gone: "note_gone",
  telling_out_of_reach: "out_of_reach",
  telling_not_direct: "not_direct",
  // send_note_telling() checks the writer as note_for_record() does.
  memory_not_member: "out_of_reach",
  memory_out_of_reach: "out_of_reach",
};

/** The database's refusal as a reason; anything else is logged and is "try again". */
export function tellingRefusalFor(error: { code?: string; hint?: string | null; message?: string }, where: string): TellingRefusal {
  const known = error.hint ? HINTS[error.hint] : undefined;
  if (known) return known;
  if (error.code === "42501") return "not_yours";
  console.error(`[tellings] ${where} failed:`, error);
  return "try_again";
}

function refused<T>(error: { code?: string; hint?: string | null; message?: string }, where: string): TellingResult<T> {
  return { ok: false, refusal: tellingRefusalFor(error, where) };
}

/** One judgement for the record, from what ./tell-parent.ts's checkNote answered. */
export type Judgement = {
  verdict: TellingVerdict;
  /** "code" for a counsellor's note, else the model that answered. */
  checkedBy: string;
  answers: NoteVerdict["answers"];
  /** The words for the family; only for direct and writer. */
  words: string | null;
};

/**
 * checkNote's answer as a judgement for the record: a verdict carries its
 * outcome, who answered and the seven answers; a check that failed is held
 * back under the name of who was asked. The words for the family are the
 * caller's (Rahat writes them for direct and writer only).
 */
export function judgementFrom(result: TellResult, askedOf: string, words: string | null): Judgement {
  if ("failed" in result) return { verdict: "failed", checkedBy: askedOf, answers: null, words: null };
  const v = result.verdict;
  return { verdict: v.outcome, checkedBy: v.model, answers: v.answers, words: v.outcome === "never" ? null : words };
}

/**
 * For Rahat's server (the service role): records its judgement of the current
 * version of a note on a child. `send` asks for a direct send; the database
 * sends only while the school's direct sending is open, and offers it to the
 * writer otherwise. Answers the telling's id and what became of it.
 */
export async function recordTelling(
  service: Db,
  noteId: string,
  j: Judgement,
  send: boolean,
): Promise<TellingResult<{ id: string; state: TellingState }>> {
  const { data, error } = await service.rpc("tell_parent_record", {
    p_note: noteId,
    p_verdict: j.verdict,
    p_checked_by: j.checkedBy,
    p_answers: (j.answers ?? null) as Json,
    p_words: j.words as string,
    p_send: send,
  });
  if (error) return refused(error, "tell_parent_record");
  const row = data?.[0];
  if (!row) return refused({ message: "tell_parent_record answered no row" }, "tell_parent_record");
  return { ok: true, value: { id: row.telling_id, state: row.telling_state as TellingState } };
}

/** The note's writer sends what Rahat offered as "Tell the parent?", in their words. */
export async function sendTelling(db: Db, tellingId: string, words: string): Promise<TellingResult<null>> {
  const { error } = await db.rpc("send_note_telling", { p_telling: tellingId, p_words: words });
  if (error) return refused(error, "send_note_telling");
  return { ok: true, value: null };
}

/** A member of staff who may read the note, or the admin, marks what Rahat sent on its own as "shouldn't have gone". */
export async function markTellingWrong(db: Db, tellingId: string): Promise<TellingResult<null>> {
  const { error } = await db.rpc("telling_should_not_have_gone", { p_telling: tellingId });
  if (error) return refused(error, "telling_should_not_have_gone");
  return { ok: true, value: null };
}

/** One thing a family was told about a note on their child. */
export type ToldToFamily = {
  id: string;
  studentId: string;
  words: string;
  /** Rahat sent it on its own ("From Rahat, for 4-A's school team"), or a teacher did. */
  fromRahat: boolean;
  /** The teacher's name, when a teacher sent it. */
  sentByName: string | null;
  /** The child's Section when it was sent; null if they had none. */
  sectionLabel: string | null;
  sentAt: string;
};

/** What the signed-in parent was told about their own children at a school, newest first. A failed read throws. */
export async function readToldToFamily(db: Db, schoolId: string): Promise<ToldToFamily[]> {
  const rows = readData(await db.rpc("notes_told_to_my_family", { s: schoolId })) ?? [];
  return rows.map((r) => ({
    id: r.telling_id,
    studentId: r.student_id,
    words: r.words,
    fromRahat: r.from_rahat,
    sentByName: r.sent_by_name,
    sectionLabel: r.section_label,
    sentAt: r.sent_at,
  }));
}
