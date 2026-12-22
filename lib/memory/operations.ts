/**
 * Memory's operations (docs/memory.md, section 2; the plan's pull request 2): what the
 * screens, the parent routes and later the Rahat bar call to write and read a
 * person's diary and the shared file on a child, and to keep the copy in
 * Supermemory in step with them.
 *
 * The database holds every rule (migration 20261031120000): who keeps a diary
 * on which side, who writes on record about which child or application, the
 * kinds, the dates, versions and permanence. These functions call it as the
 * signed-in person and put its refusals into a small set of reasons; the
 * caller puts a reason into words. Nothing here reads past the rules.
 *
 * The copy is sent after the person has seen the save (the caller schedules
 * copyAfterWrite with next/server's after()), in time order, and a failed or
 * missing copy never fails a write: the row stays unsent, and the person's
 * next write or the re-index command sends it again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { createSupermemoryCopy, diaryNamespace, documentFor, namespaceFor, productKey, sharedNamespace } from "./copy.mjs";
import type { CopyHit, MemoryCopy, MemoryRow, MemoryTable } from "./copy.mjs";
import { likeness, relatedFrom } from "./related";
import { jevAsker, type Asker } from "@/lib/jev/system-one";
import { todayInIndia } from "@/lib/attendance/register";
import { readForPromise, type PromiseReading, type PromiseWriter } from "./promise-reader";

export type { MemoryCopy, MemoryTable } from "./copy.mjs";

type Db = SupabaseClient<Database>;

export type MemorySide = "staff" | "parent";
export type MemoryKind = "note" | "preference" | "commitment";

/** Why the database refused, as a reason the caller words. */
export type MemoryRefusal =
  | "not_member"
  | "kind"
  | "body"
  | "dates"
  | "about"
  | "out_of_reach"
  | "not_yours"
  | "replaced"
  | "fixed"
  | "not_admin"
  | "try_again";

export type MemoryResult<T> = { ok: true; value: T } | { ok: false; refusal: MemoryRefusal };

/** Where a copy is to be removed from Supermemory, after the rows are gone. */
export type CopiesToRemove = { namespace: string; documentIds: string[] };

/** The longest entry the database takes (memory_text_checks). */
export { MEMORY_MAX } from "./limits";

const HINTS: Record<string, MemoryRefusal> = {
  memory_not_member: "not_member",
  memory_kind: "kind",
  memory_body: "body",
  memory_dates: "dates",
  memory_about: "about",
  memory_out_of_reach: "out_of_reach",
  memory_not_yours: "not_yours",
  memory_replaced: "replaced",
  memory_fixed: "fixed",
  memory_not_admin: "not_admin",
};

/** The database's refusal as a reason; anything else is logged and is "try again". */
export function refusalFor(error: { code?: string; hint?: string | null; message?: string }, where: string): MemoryRefusal {
  const known = error.hint ? HINTS[error.hint] : undefined;
  if (known) return known;
  if (error.code === "42501") return "not_yours";
  console.error(`[memory] ${where} failed:`, error);
  return "try_again";
}

function refused<T>(error: { code?: string; hint?: string | null; message?: string }, where: string): MemoryResult<T> {
  return { ok: false, refusal: refusalFor(error, where) };
}

/**
 * Rahat's copy in Supermemory for this server, or null without a product key.
 * Made once per process.
 */
let made: { copy: MemoryCopy | null } | null = null;
export function memoryCopy(): MemoryCopy | null {
  if (!made) made = { copy: createSupermemoryCopy(productKey(process.env)) };
  return made.copy;
}

// ─── The diary ──────────────────────────────────────────────────────────────

export type NewEntry = {
  schoolId: string;
  /** The screen's own key for this save, so a repeated Save writes one entry. */
  key: string;
  side: MemorySide;
  kind: MemoryKind;
  body: string;
  /** The day it is about; today in India when null. */
  aboutOn: string | null;
  /** The day a commitment is due; only a commitment has one. */
  dueOn: string | null;
  /** At most one of these: what the entry is about. */
  studentId: string | null;
  sectionId: string | null;
  applicationId: string | null;
  staffId: string | null;
  /** The page or action it was written from. */
  sourcePlace: string | null;
};

/** A new entry in the person's own diary. Answers its id. */
export async function remember(db: Db, e: NewEntry): Promise<MemoryResult<string>> {
  // The generated types call every argument a string; the function takes
  // null for each one left out.
  const { data, error } = await db.rpc("remember", {
    s: e.schoolId,
    p_key: e.key,
    p_side: e.side,
    p_kind: e.kind,
    p_body: e.body,
    p_about_on: e.aboutOn as string,
    p_due_on: e.dueOn as string,
    p_student: e.studentId as string,
    p_section: e.sectionId as string,
    p_application: e.applicationId as string,
    p_staff: e.staffId as string,
    p_source_place: e.sourcePlace as string,
  });
  if (error) return refused(error, "remember");
  return { ok: true, value: data };
}

/** The owner corrects an entry: a new version in the same chain. Answers the new version's id. */
export async function correctEntry(
  db: Db,
  c: { entryId: string; key: string; body: string; aboutOn: string | null; dueOn: string | null },
): Promise<MemoryResult<string>> {
  const { data, error } = await db.rpc("correct_memory", {
    p_entry: c.entryId,
    p_key: c.key,
    p_body: c.body,
    p_about_on: c.aboutOn as string,
    p_due_on: c.dueOn as string,
  });
  if (error) return refused(error, "correct_memory");
  return { ok: true, value: data };
}

/** "Mark outdated": no longer true from a day, or true again with null. */
export async function closeEntry(db: Db, entryId: string, until: string | null): Promise<MemoryResult<null>> {
  const { error } = await db.rpc("close_memory", { p_entry: entryId, p_until: until as string });
  if (error) return refused(error, "close_memory");
  return { ok: true, value: null };
}

/** A commitment done, or not done after all. */
export async function markDone(db: Db, entryId: string, done: boolean): Promise<MemoryResult<null>> {
  const { error } = await db.rpc("memory_done", { p_entry: entryId, p_done: done });
  if (error) return refused(error, "memory_done");
  return { ok: true, value: null };
}

/**
 * Deletes an entry for good, every version, and answers where its copies are
 * to be removed from Supermemory.
 */
export async function forgetEntry(db: Db, entryId: string): Promise<MemoryResult<CopiesToRemove>> {
  // The owner's own row says which namespace its copies are in; another
  // person's row is not readable, and the function refuses it the same way.
  const row = await db.from("personal_memory").select("school_id, side, owner_user_id").eq("id", entryId).maybeSingle();
  if (row.error) return refused(row.error, "forget_memory read");
  if (!row.data) return { ok: false, refusal: "not_yours" };
  const { data, error } = await db.rpc("forget_memory", { p_entry: entryId });
  if (error) return refused(error, "forget_memory");
  return {
    ok: true,
    value: {
      namespace: namespaceFor("personal_memory", row.data as MemoryRow),
      documentIds: (data ?? []).filter((id): id is string => typeof id === "string"),
    },
  };
}

// ─── The shared file ────────────────────────────────────────────────────────

export type NewRecordNote = {
  schoolId: string;
  key: string;
  body: string;
  aboutOn: string | null;
  /** Exactly one: the child, or the application. */
  studentId: string | null;
  applicationId: string | null;
  sourcePlace: string | null;
};

/** A note on record about a child or an application. Answers its id. */
export async function noteForRecord(db: Db, n: NewRecordNote): Promise<MemoryResult<string>> {
  const { data, error } = await db.rpc("note_for_record", {
    s: n.schoolId,
    p_key: n.key,
    p_body: n.body,
    p_about_on: n.aboutOn as string,
    p_student: n.studentId as string,
    p_application: n.applicationId as string,
    p_source_place: n.sourcePlace as string,
  });
  if (error) return refused(error, "note_for_record");
  return { ok: true, value: data };
}

/** The writer corrects their note on record. Answers the new version's id. */
export async function correctRecordNote(
  db: Db,
  c: { noteId: string; key: string; body: string; aboutOn: string | null },
): Promise<MemoryResult<string>> {
  const { data, error } = await db.rpc("correct_record_note", {
    p_note: c.noteId,
    p_key: c.key,
    p_body: c.body,
    p_about_on: c.aboutOn as string,
  });
  if (error) return refused(error, "correct_record_note");
  return { ok: true, value: data };
}

/** The writer marks their note on record no longer true from a day, or true again. */
export async function closeRecordNote(db: Db, noteId: string, until: string | null): Promise<MemoryResult<null>> {
  const { error } = await db.rpc("close_record_note", { p_note: noteId, p_until: until as string });
  if (error) return refused(error, "close_record_note");
  return { ok: true, value: null };
}

/** The school's admin removes a note on record, every version; answers where its copies go. */
export async function removeRecordNote(db: Db, noteId: string): Promise<MemoryResult<CopiesToRemove>> {
  const row = await db.from("record_notes").select("school_id").eq("id", noteId).maybeSingle();
  if (row.error) return refused(row.error, "remove_record_note read");
  if (!row.data) return { ok: false, refusal: "not_admin" };
  const { data, error } = await db.rpc("remove_record_note", { p_note: noteId });
  if (error) return refused(error, "remove_record_note");
  return {
    ok: true,
    value: {
      namespace: sharedNamespace(row.data.school_id),
      documentIds: (data ?? []).filter((id): id is string => typeof id === "string"),
    },
  };
}

// ─── Reading ────────────────────────────────────────────────────────────────
// Each read goes through the database's own function and its rules; a failed
// read throws (lib/supabase/read-guard.ts), never answers an empty list.

/** The person's own diary on one side, newest first; every version with all. */
export async function listMyMemory(db: Db, schoolId: string, side: MemorySide, all = false) {
  return readData(await db.rpc("my_memory_list", { s: schoolId, p_side: side, p_all: all })) ?? [];
}

/** What the person may read about a child: their own entries, and the shared file if they reach it. */
export async function aboutChild(db: Db, schoolId: string, studentId: string) {
  return readData(await db.rpc("memory_about", { s: schoolId, p_student: studentId })) ?? [];
}

/** The notes on an application. */
export async function notesOnApplication(db: Db, schoolId: string, applicationId: string) {
  return readData(await db.rpc("application_notes", { s: schoolId, p_application: applicationId })) ?? [];
}

/** A child's history at the school, oldest first. */
export async function childTimeline(db: Db, schoolId: string, studentId: string) {
  return readData(await db.rpc("child_timeline", { s: schoolId, p_student: studentId })) ?? [];
}

/** Where a child was on a day: their Section and its Class teacher. */
export async function placeAsOf(db: Db, schoolId: string, studentId: string, on: string) {
  return readData(await db.rpc("place_as_of", { s: schoolId, p_student: studentId, p_on: on }))?.[0] ?? null;
}

// ─── Searching by meaning (the memory plan, pull request 8) ────────────────
// Supermemory answers which versions are alike; nothing it answers shows
// unless the reader's own read returned that row (lib/memory/related.ts).
// With no key, out of credit, down or slow, a search answers null and the
// screen goes back to matching the words itself.

/** How many versions one search asks for. */
const SEARCH_LIMIT = 30;
/** How alike an entry must be to count as related (0 to 1; Supermemory's v5 default is 0.3, broad). */
const RELATED_THRESHOLD = 0.5;
/** How long a page waits for Supermemory before it does without. */
const SEARCH_WAIT_MS = 3000;

function inTime<T>(work: Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), SEARCH_WAIT_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/**
 * What Supermemory finds for the words among the person's own diary on the
 * staff side and the notes they put on the record; null when it cannot say.
 */
export async function searchOwnMemory(
  copy: MemoryCopy | null,
  who: { schoolId: string; userId: string; staffId: string },
  words: string,
): Promise<CopyHit[] | null> {
  if (!copy || words.trim() === "") return null;
  const [diary, record] = await inTime(
    Promise.all([
      copy.search(diaryNamespace(who.schoolId, "staff", who.userId), words, { limit: SEARCH_LIMIT }),
      copy.search(sharedNamespace(who.schoolId), words, { writerStaffId: who.staffId, limit: SEARCH_LIMIT }),
    ]),
  ).then((answer) => answer ?? [null, null]);
  if (diary === null || record === null) return null;
  return [...diary, ...record];
}

/** A row "Related" may show, in the shape the note views read. */
export type RelatedRow = {
  entry_id: string;
  chain_id: string;
  on_record: boolean;
  mine: boolean;
  kind: string;
  body: string;
  about_on: string;
  until_on: string | null;
  due_on: string | null;
  done_at: string | null;
  noted_at: string;
  corrected: boolean;
  writer_name: string | null;
};

/**
 * The entries related to one of the person's own on the staff side, the
 * closest first: for an entry about a child, from what the reader may see
 * about that child (memory_about: their own diary and the notes on record);
 * about an application, from its notes (application_notes); otherwise from
 * their own diary. Null when Supermemory cannot say; empty when the entry is
 * not one this reader may see.
 */
export async function findRelated(
  db: Db,
  copy: MemoryCopy | null,
  who: { schoolId: string; userId: string },
  entry: { id: string; onRecord: boolean },
): Promise<RelatedRow[] | null> {
  if (!copy) return null;
  const read = entry.onRecord
    ? await db.from("record_notes").select("chain_id, body, student_id, application_id").eq("school_id", who.schoolId).eq("id", entry.id).is("replaced_at", null).maybeSingle()
    : await db.from("personal_memory").select("chain_id, body, student_id, application_id").eq("school_id", who.schoolId).eq("side", "staff").eq("id", entry.id).is("replaced_at", null).maybeSingle();
  const self = readData(read);
  if (!self) return [];
  const query = self.body.slice(0, 500);
  const narrow = self.student_id ? { studentId: self.student_id } : self.application_id ? { applicationId: self.application_id } : {};
  const searches = Promise.all([
    copy.search(diaryNamespace(who.schoolId, "staff", who.userId), query, { ...narrow, limit: SEARCH_LIMIT, threshold: RELATED_THRESHOLD }),
    self.student_id || self.application_id
      ? copy.search(sharedNamespace(who.schoolId), query, { ...narrow, limit: SEARCH_LIMIT, threshold: RELATED_THRESHOLD })
      : Promise.resolve([] as CopyHit[]),
  ]);
  const [hits, candidates] = await Promise.all([
    inTime(searches),
    self.student_id
      ? aboutChild(db, who.schoolId, self.student_id)
      : self.application_id
        ? notesOnApplication(db, who.schoolId, self.application_id)
        : listMyMemory(db, who.schoolId, "staff").then((rows) =>
            rows
              .filter((r) => !r.child_masked)
              .map((r) => ({
                entry_id: r.entry_id,
                chain_id: r.chain_id,
                on_record: false,
                mine: true,
                kind: r.kind,
                body: r.body,
                about_on: r.about_on,
                until_on: r.until_on,
                due_on: r.due_on,
                done_at: r.done_at,
                noted_at: r.noted_at,
                corrected: r.corrected,
                writer_name: null,
              })),
          ),
  ]);
  if (!hits || hits[0] === null || hits[1] === null) return null;
  return relatedFrom(candidates as RelatedRow[], likeness(hits[0], hits[1]), { chainId: self.chain_id });
}

// ─── The copy ───────────────────────────────────────────────────────────────

/**
 * Sends these versions to Supermemory in the order they were noted, and
 * records each answer on the row (memory_copy_made). A version sent before
 * (closed, or a promise done) replaces its earlier copy rather than adding to
 * it. A version deleted between the send and the record has its new copy
 * removed again.
 */
export async function sendCopies(db: Db, copy: MemoryCopy | null, table: MemoryTable, ids: string[]): Promise<{ sent: number; failed: number }> {
  const tally = { sent: 0, failed: 0 };
  if (!copy || ids.length === 0) return tally;
  const { data, error } = await db.from(table).select("*").in("id", ids).order("noted_at");
  if (error) {
    console.error(`[memory] reading ${table} to copy failed:`, error);
    return tally;
  }
  for (const row of (data ?? []) as MemoryRow[]) {
    const namespace = namespaceFor(table, row);
    const answer = await copy.send(namespace, documentFor(table, row), row.copy_document_id ?? null);
    const recorded = await db.rpc(
      "memory_copy_made",
      answer.ok ? { p_entry: row.id, p_state: "sent", p_document_id: answer.documentId } : { p_entry: row.id, p_state: "failed" },
    );
    if (answer.ok) tally.sent += 1;
    else tally.failed += 1;
    if (recorded.error) {
      if (answer.ok && recorded.error.hint === "memory_not_yours") await copy.remove(namespace, [answer.documentId]);
      else console.error("[memory] recording a copy failed:", recorded.error);
    }
  }
  return tally;
}

/** How many of a person's unsent versions one write sends again. */
const RETRY_PER_WRITE = 20;

/**
 * After a write the person has seen: send the versions it made or changed,
 * then any of the person's own versions still unsent at that school (a send
 * that failed before, or one made while there was no key).
 */
export async function copyAfterWrite(
  db: Db,
  copy: MemoryCopy | null,
  w: { table: MemoryTable; ids: string[]; schoolId: string },
): Promise<void> {
  if (!copy) return;
  await sendCopies(db, copy, w.table, w.ids);
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return;
  for (const table of ["personal_memory", "record_notes"] as const) {
    const unsent =
      table === "personal_memory"
        ? await db.from(table).select("id").eq("school_id", w.schoolId).eq("owner_user_id", user.id).neq("copy_state", "sent").order("noted_at").limit(RETRY_PER_WRITE)
        : await db.from(table).select("id").eq("school_id", w.schoolId).eq("writer_user_id", user.id).neq("copy_state", "sent").order("noted_at").limit(RETRY_PER_WRITE);
    if (unsent.error) {
      console.error(`[memory] reading unsent ${table} failed:`, unsent.error);
      continue;
    }
    const ids = (unsent.data ?? []).map((r) => r.id).filter((id) => !(table === w.table && w.ids.includes(id)));
    await sendCopies(db, copy, table, ids);
  }
}

/** Removes a deleted entry's copies; a failure is logged and left to the re-index command. */
export async function removeCopies(copy: MemoryCopy | null, gone: CopiesToRemove): Promise<void> {
  if (!copy || gone.documentIds.length === 0) return;
  const ok = await copy.remove(gone.namespace, gone.documentIds);
  if (!ok) console.error(`[memory] ${gone.documentIds.length} copies left in Supermemory for the re-index command`);
}

// ─── Rahat picks up promises (the memory plan, pull request 9) ─────────────

/**
 * JEV for reading notes for promises, or null without TYPESAFE_API_KEY, when
 * Rahat reads no note. Nobody waits on the read, so it may take longer than a
 * notice's. Made once per process.
 */
let asking: { asker: Asker | null } | null = null;
export function promiseAsker(): Asker | null {
  if (!asking) asking = { asker: jevAsker(process.env, fetch, undefined, 15_000) };
  return asking.asker;
}

/**
 * After a staff note is saved and seen: Rahat reads it once for a dated
 * promise of the writer's own (lib/memory/promise-reader.ts) and, when it
 * finds one, adds it to the writer's diary as Rahat's (rahat_promise, as the
 * writer), then copies it to Supermemory like any entry. Answers the
 * promise's id, or null. Nothing is asked without a JEV key. A failed read is
 * logged and is never taken as "no promise"; nothing is recorded, so the note
 * is read again if it is corrected. What a note said is never logged.
 */
export async function pickUpPromise(
  db: Db,
  asker: Asker | null,
  copy: MemoryCopy | null,
  from: { table: MemoryTable; id: string; body: string; schoolId: string; writer?: PromiseWriter | null },
  today: string = todayInIndia(),
): Promise<string | null> {
  if (!asker) return null;
  let read: PromiseReading;
  try {
    read = await readForPromise(asker, from.body, today, from.writer ?? null);
  } catch (error) {
    console.error("[memory] reading a note for a promise failed:", error);
    return null;
  }
  if (read.kind === "none") {
    if (read.model) console.info(`[memory] no promise in a note (${read.why}; JEV request ${read.requestId ?? "unknown"})`);
    return null;
  }
  // The generated types call every argument a string.
  const { data, error } = await db.rpc("rahat_promise", {
    p_from_table: from.table,
    p_from_version: from.id,
    p_body: read.body,
    p_due_on: read.dueOn,
    p_model: read.model as string,
  });
  if (error) {
    console.error("[memory] rahat_promise refused:", error.hint ?? error.code, error.message);
    return null;
  }
  if (!data) return null;
  console.info(`[memory] Rahat picked up a promise (JEV request ${read.requestId ?? "unknown"})`);
  await copyAfterWrite(db, copy, { table: "personal_memory", ids: [data], schoolId: from.schoolId });
  return data;
}

/**
 * "Not promised": the owner takes a promise Rahat picked up off their list
 * for good, every version, and its note is never picked up again. Answers
 * where its copies are, for removeCopies.
 */
export async function notAPromise(db: Db, entryId: string): Promise<MemoryResult<CopiesToRemove>> {
  const row = await db.from("personal_memory").select("school_id, side, owner_user_id").eq("id", entryId).maybeSingle();
  if (row.error) return refused(row.error, "not_a_promise read");
  if (!row.data) return { ok: false, refusal: "not_yours" };
  const { data, error } = await db.rpc("not_a_promise", { p_entry: entryId });
  if (error) return refused(error, "not_a_promise");
  return {
    ok: true,
    value: {
      namespace: namespaceFor("personal_memory", row.data as MemoryRow),
      documentIds: (data ?? []).filter((id): id is string => typeof id === "string"),
    },
  };
}
