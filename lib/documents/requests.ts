/**
 * "Send to be issued" (the documents' core, pull request 10, part b; mock-up
 * https://claude.ai/artifact/WTtkEQLemC2prGiL4zw9bZ, picture 5): a member of
 * staff who may not issue sends a Rahat document to whoever may (the
 * principal for the child, and the school's admin). They issue it, or send it
 * back with a note; the sender, or the document's owner, may take it back
 * while it waits. While it waits it stays exactly as sent (the owner's answer
 * of 3 November 2026): the database refuses every edit until then
 * (documents_for_change(), hint documents_waiting).
 *
 * This file reads where a document stands for its page, and sends, takes back
 * and sends back, each as the signed-in person: row-level security and the
 * database functions of migration 20261103140000 decide who may. A failed
 * read throws (readData), so the page shows "couldn't load" rather than a
 * document that looks as if it never was sent.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { ISSUE_KINDS, type IssueKind } from "./issue";
import { namesFor } from "./reads";
import { cleanText, TITLE_MAX } from "./rules";
import { DOCUMENTS_WORDS, ISSUE_WORDS, REQUEST_NOTE_MAX, REQUEST_WORDS } from "./words";

type Db = SupabaseClient<Database>;

/** A request still waiting, as the document's page shows it. */
export type OpenRequest = {
  id: string;
  kind: IssueKind;
  /** The child it is about, as the sender chose it; Issue keeps it. */
  child: { id: string; name: string } | null;
  title: string;
  note: string | null;
  sentByName: string;
  sentByMe: boolean;
  sentAt: string;
};

/** The newest request, sent back: the reply, by whom and when. */
export type SentBack = { reply: string; byName: string; byMe: boolean; at: string };

export type RequestState = {
  open: OpenRequest | null;
  sentBack: SentBack | null;
  /** The sender or the document's owner may take an open request back. */
  mayTakeBack: boolean;
};

export const NO_REQUEST: RequestState = { open: null, sentBack: null, mayTakeBack: false };

/** Who sent or answered, when the person's name is gone from the staff list. */
const SOMEONE = "A colleague";

/**
 * Where a Workspace document stands: waiting to be issued, sent back, or
 * neither. Only the newest request counts: an older one sent back says
 * nothing once the document has been sent again, issued or taken back.
 */
export async function readRequestState(
  db: Db,
  r: { schoolId: string; documentId: string; userId: string; isOwner: boolean },
): Promise<RequestState> {
  const rows =
    readData(
      await db
        .from("document_issue_requests")
        .select("id, kind, student_id, title, note, sent_by, sent_at, closed_at, closed_by, outcome, reply")
        .eq("school_id", r.schoolId)
        .eq("document_id", r.documentId)
        .order("sent_at", { ascending: false })
        .limit(1),
    ) ?? [];
  const newest = rows[0];
  if (!newest) return NO_REQUEST;
  if (newest.closed_at === null) {
    const [names, child] = await Promise.all([
      namesFor(db, r.schoolId, [newest.sent_by]),
      newest.student_id
        ? db.from("students").select("id, full_name").eq("id", newest.student_id).eq("school_id", r.schoolId).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    const c = readData(child) as { id: string; full_name: string } | null;
    const sentByMe = newest.sent_by === r.userId;
    return {
      open: {
        id: newest.id,
        kind: (ISSUE_KINDS as readonly string[]).includes(newest.kind) ? (newest.kind as IssueKind) : "other",
        child: c ? { id: c.id, name: c.full_name } : null,
        title: newest.title,
        note: newest.note,
        sentByName: (newest.sent_by && names.get(newest.sent_by)) || SOMEONE,
        sentByMe,
        sentAt: newest.sent_at,
      },
      sentBack: null,
      mayTakeBack: sentByMe || r.isOwner,
    };
  }
  if (newest.outcome === "sent_back" && newest.reply) {
    const names = await namesFor(db, r.schoolId, [newest.closed_by]);
    return {
      open: null,
      sentBack: {
        reply: newest.reply,
        byName: (newest.closed_by && names.get(newest.closed_by)) || SOMEONE,
        byMe: newest.closed_by === r.userId,
        at: newest.closed_at,
      },
      mayTakeBack: false,
    };
  }
  return NO_REQUEST;
}

// ─── the writes ─────────────────────────────────────────────────────────────

export type RequestAnswer = { ok: true } | { ok: false; error: string };

type DbError = { code?: string; hint?: string | null; message?: string };

const r = REQUEST_WORDS.errors;

/** The database's refusal in words; anything unknown is logged and is "try again". */
function refusal(error: DbError, where: string): string {
  switch (error.hint) {
    case "documents_waiting":
      return r.waiting;
    case "documents_locked":
      return r.editing;
    case "documents_issue_kind":
      return r.kind;
    case "documents_issue_child":
      return ISSUE_WORDS.errors.child;
    case "documents_title":
      return ISSUE_WORDS.errors.title;
    case "documents_issue_note":
      return r.note;
    case "documents_issue_reply":
      return r.reply;
    case "documents_issue_empty":
      return ISSUE_WORDS.errors.empty;
    case "documents_kind":
      return r.notADocument;
    case "documents_request_gone":
      return r.gone;
    case "documents_not_found":
    case "documents_deleted":
      return ISSUE_WORDS.errors.gone;
    case "documents_no_access":
      return DOCUMENTS_WORDS.refusals.no_access;
  }
  if (error.code === "42501") return DOCUMENTS_WORDS.refusals.no_access;
  console.error(`[documents/requests] ${where} failed:`, error);
  return DOCUMENTS_WORDS.refusals.try_again;
}

/** Sends a document to be issued, with its kind, its child, the title it is issued with and a note. */
export async function sendToBeIssued(
  db: Db,
  input: { documentId: string; kind: unknown; studentId: string | null; title: unknown; note: unknown },
): Promise<RequestAnswer> {
  if (!(ISSUE_KINDS as readonly unknown[]).includes(input.kind)) return { ok: false, error: ISSUE_WORDS.errors.kind };
  const title = cleanText(input.title, TITLE_MAX);
  if (!title) return { ok: false, error: ISSUE_WORDS.errors.title };
  const raw = typeof input.note === "string" ? input.note.trim() : "";
  if (raw.length > REQUEST_NOTE_MAX) return { ok: false, error: r.note };
  const { error } = await db.rpc("send_document_to_be_issued", {
    p_document: input.documentId,
    p_kind: input.kind as string,
    // No child is null; the generated types cannot say a SQL argument takes one.
    p_student: input.studentId as string,
    p_title: title,
    ...(raw ? { p_note: raw } : {}),
  });
  return error ? { ok: false, error: refusal(error, "send_document_to_be_issued") } : { ok: true };
}

/** Takes back a request still waiting: the sender, or the document's owner. */
export async function takeBack(db: Db, requestId: string): Promise<RequestAnswer> {
  const { error } = await db.rpc("take_back_issue_request", { p_request: requestId });
  return error ? { ok: false, error: refusal(error, "take_back_issue_request") } : { ok: true };
}

/** Sends a waiting document back to its sender with a note on what to change: whoever may issue it. */
export async function sendBack(db: Db, input: { requestId: string; reply: unknown }): Promise<RequestAnswer> {
  const reply = typeof input.reply === "string" ? input.reply.trim() : "";
  if (!reply || reply.length > REQUEST_NOTE_MAX) return { ok: false, error: r.reply };
  const { error } = await db.rpc("send_back_issue_request", { p_request: input.requestId, p_reply: reply });
  return error ? { ok: false, error: refusal(error, "send_back_issue_request") } : { ok: true };
}
