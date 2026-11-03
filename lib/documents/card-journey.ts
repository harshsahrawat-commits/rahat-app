/**
 * What the Class teacher types on her Section's report cards, and each
 * card's way to the principal (the documents' core, pull request 11, part
 * b; the owner's answers 1a and 2a of 3 November 2026).
 *
 * Three places on a card are records Rahat does not keep: what the child
 * says ("In the child's words"), the parent's feedback and the result of the
 * year. The Class teacher types them on each child's card; a place left empty
 * prints as a blank line, to be filled in by hand at the meeting. She then
 * sends the cards to the principal, who issues them child by child and sends
 * back only a card that needs changing, with a note. While a card waits with
 * the principal nobody types on it, so whoever issues it reads what was sent.
 *
 * This file reads what is typed and where each card stands, and types and
 * sends, each as the signed-in person: row-level security and the database
 * functions of migration 20261103180000 decide who may
 * (report_cards_may_prepare(), send_report_cards()). A failed read throws
 * (readData), so a page shows "couldn't load" rather than a card that looks
 * as if nothing was typed or sent.
 *
 * Server-only.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { CARD_NOTE_MAX, isTypedField, TYPED_FIELDS, TYPED_MAX, type TypedField } from "./card-typed";
import { fieldsIn } from "./fields";
import type { CardRecords } from "./fill";
import { namesFor } from "./reads";
import { forChildren } from "./section-cards";
import { COULDNT_REACH } from "./words";

export { CARD_NOTE_MAX, isTypedField, TYPED_FIELDS, TYPED_MAX, type TypedField };

type Db = SupabaseClient<Database>;

/** The typed places a card's layout has, in page order: only these are offered for typing. */
export function typedFieldsIn(layout: unknown): TypedField[] {
  return fieldsIn(layout).filter(isTypedField);
}

/** A card's record of what was typed on it, put in the places it prints. */
export function withTyped(records: CardRecords, typed: Partial<Record<TypedField, string>>): CardRecords {
  const values = { ...records.values };
  for (const field of TYPED_FIELDS) values[field] = typed[field] ?? null;
  return { ...records, values };
}

export type CardStatus = "waiting" | "sent_back" | "issued";

/** Where a child's card for the term stands on its way to the principal. */
export type CardRequest = {
  id: string;
  status: CardStatus;
  /** The Class teacher's note with the cards, and her name. */
  note: string | null;
  sentByName: string;
  /** The principal's note when it was sent back. */
  reply: string | null;
  repliedByName: string | null;
  /** When it was sent; when it was sent back, for a card sent back. */
  at: string;
};

export type CardState = { typed: Partial<Record<TypedField, string>>; request: CardRequest | null };

const NOTHING: CardState = { typed: {}, request: null };

/** Who sent a card back, when the person's name is gone from the staff list. */
const SOMEONE = "The principal";
/** Who sent a card, likewise. */
const THE_CLASS_TEACHER = "The Class teacher";

/**
 * What is typed on each child's card for the term, and where each card
 * stands. A child with nothing typed and nothing sent has the empty state.
 */
export async function readCardStates(db: Db, schoolId: string, termId: string, studentIds: readonly string[]): Promise<Map<string, CardState>> {
  const ids = [...new Set(studentIds)];
  if (ids.length === 0) return new Map();
  const [entries, requests] = await Promise.all([
    forChildren(ids, (piece, from, to) =>
      db
        .from("report_card_entries")
        .select("id, student_id, field, body")
        .eq("school_id", schoolId)
        .eq("term_id", termId)
        .in("student_id", piece)
        .order("id")
        .range(from, to),
    ),
    forChildren(ids, (piece, from, to) =>
      db
        .from("report_card_requests")
        .select("id, student_id, status, note, sent_by, sent_at, reply, replied_by, replied_at")
        .eq("school_id", schoolId)
        .eq("term_id", termId)
        .in("student_id", piece)
        .order("id")
        .range(from, to),
    ),
  ]);
  const names = await namesFor(db, schoolId, requests.flatMap((r) => [r.sent_by, r.replied_by]));
  const states = new Map<string, CardState>();
  const stateOf = (id: string) => {
    let s = states.get(id);
    if (!s) {
      s = { typed: {}, request: null };
      states.set(id, s);
    }
    return s;
  };
  for (const e of entries) if (isTypedField(e.field)) stateOf(e.student_id).typed[e.field] = e.body;
  for (const r of requests) {
    if (r.status !== "waiting" && r.status !== "sent_back" && r.status !== "issued") continue;
    stateOf(r.student_id).request = {
      id: r.id,
      status: r.status,
      note: r.note,
      sentByName: (r.sent_by && names.get(r.sent_by)) || THE_CLASS_TEACHER,
      reply: r.status === "sent_back" ? r.reply : null,
      repliedByName: r.status === "sent_back" ? (r.replied_by && names.get(r.replied_by)) || SOMEONE : null,
      at: r.status === "sent_back" && r.replied_at ? r.replied_at : r.sent_at,
    };
  }
  for (const id of ids) if (!states.has(id)) states.set(id, NOTHING);
  return states;
}

/** A card the Class teacher may send: one not with the principal and not issued. */
export const maySend = (state: CardState | undefined) => !state?.request || state.request.status === "sent_back";

/** A card she may type on: one not with the principal. An issued card is changed by the principal correcting it. */
export const mayType = (state: CardState | undefined) => !state?.request || state.request.status === "sent_back";

/** A printed report card for a child and term, as the issuer reads it. */
export type PrintedCard = { id: string; number: string; replaces_id: string | null };

/** The card standing for the child and term: printed, and replaced by no printed card (one card per child per term). */
export function standingCard<T extends PrintedCard>(cards: readonly T[]): T | null {
  const replaced = new Set(cards.map((c) => c.replaces_id).filter(Boolean));
  return cards.find((c) => !replaced.has(c.id)) ?? null;
}

// ─── the writes ─────────────────────────────────────────────────────────────

export const CARD_JOURNEY_WORDS = {
  errors: {
    notYours: "Only the child's Class teacher, or whoever issues the school's report cards, types on this card.",
    field: "Only the child's words, the parent's feedback and the result of the year are typed on a card.",
    body: `A place on a card holds up to ${TYPED_MAX.toLocaleString("en-IN")} characters.`,
    term: "This term isn't one of the current session's, so its cards can't be changed. Reload the page.",
    waiting: "This card is with the principal now, so it can't be changed until it's issued or sent back.",
    notClassTeacher: "Only the Class teacher of this Section sends its report cards.",
    notInSection: "A card can be sent only for a child who is in this class today. Reload the page.",
    note: `A note is up to ${CARD_NOTE_MAX.toLocaleString("en-IN")} characters.`,
    nothing: "There are no cards left to send.",
    gone: "This card isn't waiting for you any more: it was issued, or sent back, a moment ago. Reload the page.",
    reply: `Say what should be changed, in up to ${CARD_NOTE_MAX.toLocaleString("en-IN")} characters.`,
    tryAgain: COULDNT_REACH,
  },
} as const;

export type JourneyAnswer<T = undefined> = { ok: true; value: T } | { ok: false; error: string };

type DbError = { code?: string; hint?: string | null; message?: string };

const e = CARD_JOURNEY_WORDS.errors;

/** The database's refusal in words; anything unknown is logged and is "try again". */
function refusal(error: DbError, where: string): string {
  switch (error.hint) {
    case "report_card_not_yours":
      return e.notYours;
    case "report_card_field":
      return e.field;
    case "report_card_body":
      return e.body;
    case "report_card_term":
      return e.term;
    case "report_card_waiting":
      return e.waiting;
    case "documents_not_class_teacher":
      return e.notClassTeacher;
    case "report_card_not_in_section":
      return e.notInSection;
    case "report_card_note":
      return e.note;
    case "report_card_gone":
      return e.gone;
    case "report_card_reply":
      return e.reply;
  }
  if (error.code === "42501") return e.notYours;
  console.error(`[documents/card-journey] ${where} failed:`, error);
  return e.tryAgain;
}

/**
 * Types what is on a child's card for the term, place by place; an empty
 * place is cleared. Only the places given are touched, one after another, so
 * a refusal part way leaves the earlier places saved.
 */
export async function typeOnCard(
  db: Db,
  input: { studentId: string; termId: string; typed: Partial<Record<TypedField, unknown>> },
): Promise<JourneyAnswer> {
  const places: [TypedField, string][] = [];
  for (const field of TYPED_FIELDS) {
    if (!(field in input.typed)) continue;
    const raw = input.typed[field];
    const body = typeof raw === "string" ? raw.trim() : "";
    if (body.length > TYPED_MAX) return { ok: false, error: e.body };
    places.push([field, body]);
  }
  for (const [field, body] of places) {
    const { error } = await db.rpc("write_report_card_entry", { p_student: input.studentId, p_term: input.termId, p_field: field, p_body: body });
    if (error) return { ok: false, error: refusal(error, "write_report_card_entry") };
  }
  return { ok: true, value: undefined };
}

/** "Send to the principal": the cards of the children named, with a note. Answers how many went. */
export async function sendCards(
  db: Db,
  input: { sectionId: string; termId: string; studentIds: readonly string[]; note: unknown },
): Promise<JourneyAnswer<number>> {
  if (input.studentIds.length === 0) return { ok: false, error: e.nothing };
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > CARD_NOTE_MAX) return { ok: false, error: e.note };
  const { data, error } = await db.rpc("send_report_cards", {
    p_section: input.sectionId,
    p_term: input.termId,
    p_students: [...new Set(input.studentIds)],
    ...(note ? { p_note: note } : {}),
  });
  if (error) return { ok: false, error: refusal(error, "send_report_cards") };
  return { ok: true, value: typeof data === "number" ? data : 0 };
}

/** "Send back": a waiting card returns to the Class teacher with a note on what to change. Whoever may issue it. */
export async function sendBackCard(db: Db, input: { requestId: string; reply: unknown }): Promise<JourneyAnswer> {
  const reply = typeof input.reply === "string" ? input.reply.trim() : "";
  if (!reply || reply.length > CARD_NOTE_MAX) return { ok: false, error: e.reply };
  const { error } = await db.rpc("send_back_report_card", { p_request: input.requestId, p_reply: reply });
  return error ? { ok: false, error: refusal(error, "send_back_report_card") } : { ok: true, value: undefined };
}
