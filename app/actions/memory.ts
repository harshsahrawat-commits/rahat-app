"use server";

/**
 * Memory on the staff side (docs/memory.md; step 3 of docs/build-plan.md):
 * a member of staff keeps their own diary at the school (notes, preferences
 * and promises with a date), writes notes on record about a child or an
 * application, corrects and closes what they wrote, and deletes their own
 * diary entries for good; the school's admin removes a note on record. The
 * screens that call these come next (the memory plan, pull requests 5 and 6).
 *
 * The database holds every rule (migration 20261031120000); the checks here
 * come first only so a refusal arrives in plain words. After the person sees
 * the save, the version is copied to Supermemory (lib/memory/operations.ts),
 * and a failed copy never fails the save.
 *
 * After a staff note is saved, Rahat reads it once for a dated promise of
 * the writer's own and puts it on their list (the memory plan, pull request
 * 9; lib/memory/operations.ts, pickUpPromise), also after the person has seen
 * the save, so a slow or failed read never holds up or fails a save.
 *
 * The school comes from the address (#34). A read that fails while checking
 * answers "Couldn't reach Rahat just now", never a wrong refusal (#142).
 */

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import {
  MEMORY_MAX,
  closeEntry,
  closeRecordNote,
  copyAfterWrite,
  correctEntry,
  correctRecordNote,
  findRelated,
  forgetEntry,
  markDone,
  memoryCopy,
  notAPromise,
  noteForRecord,
  pickUpPromise,
  promiseAsker,
  remember,
  removeCopies,
  removeRecordNote,
  type MemoryKind,
  type MemoryResult,
  type MemoryTable,
} from "@/lib/memory/operations";
import { MEMORY_WORDS } from "@/lib/memory/words";
import { readWriterKind, tellFlowDeps, tellParentAbout, tellParentChecker } from "@/lib/memory/tell-parent-flow";
import { markTellingWrong } from "@/lib/memory/tellings";
import { NOTES_COPY } from "@/components/memory/copy";
import { noteView, type NoteView } from "@/components/memory/note-views";

export type MemoryActionResult = { ok: true; id: string } | { ok: false; error: string };
type Done = { ok: true } | { ok: false; error: string };

const words = MEMORY_WORDS;

/** The person, in the school of the address, or why not. */
async function gate(slug: string): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: string }> {
  const result = await staffForAction(slug);
  if (result.ok) return result;
  return {
    ok: false,
    error: result.refusal === "sign_in" ? words.signIn : result.refusal === "not_staff" ? words.refusals.not_member : words.refusals.try_again,
  };
}

/** The words as typed, trimmed, or what is wrong with them. */
function checkBody(body: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const value = typeof body === "string" ? body.trim() : "";
  if (value === "") return { ok: false, error: words.empty };
  if (value.length > MEMORY_MAX) return { ok: false, error: words.tooLong };
  return { ok: true, value };
}

/** A day as YYYY-MM-DD, or none. */
function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
const dayOrNull = (value: unknown) => value === null || isDay(value);
const idOrNull = (value: unknown) => value === null || isUuid(value);

/** A place name for "where it came from": short, or none. */
function place(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim().slice(0, 200) : null;
}

/** After the save is seen: copy what was written, and anything of the person's still unsent. */
function copyLater(actor: StaffActor, table: MemoryTable, id: string) {
  after(() => copyAfterWrite(actor.supabase, memoryCopy(), { table, ids: [id], schoolId: actor.schoolId }));
}

/**
 * After the save is seen: Rahat reads the note for a promise of the writer's
 * own (the memory plan, pull request 9). Nothing without a JEV key.
 */
function promiseLater(actor: StaffActor, table: MemoryTable, id: string, body: string) {
  const asker = promiseAsker();
  if (!asker) return;
  after(() => pickUpPromise(actor.supabase, asker, memoryCopy(), { table, id, body, schoolId: actor.schoolId }));
}

/**
 * After a note on record is saved and seen: Rahat judges it for the child's
 * parents and, when the writer is to be asked, puts "Tell the parent?" in
 * their "Waiting for you" (lib/memory/tell-parent-flow.ts). Nothing without
 * TELL_PARENT_CHECKER and its key. A failure is logged; the note stands.
 */
function tellLater(actor: StaffActor, noteId: string) {
  const judge = tellParentChecker();
  if (!judge) return;
  after(async () => {
    try {
      // Loaded here, as notices' sending does, so the actions' importers never load the server's key.
      const { createAdminClient } = await import("@/lib/supabase/admin");
      const kind = await readWriterKind(actor.supabase, actor.staffId);
      const deps = tellFlowDeps(actor.supabase, createAdminClient(), actor.schoolId, judge);
      await tellParentAbout(deps, { name: actor.fullName, kind, isCounsellor: actor.role === "counselor" }, noteId);
    } catch (error) {
      console.error("[tell-parent] a note could not be judged:", error instanceof Error ? error.message : "error");
    }
  });
}

function answer(result: MemoryResult<string>): MemoryActionResult {
  return result.ok ? { ok: true, id: result.value } : { ok: false, error: words.refusals[result.refusal] };
}

export type MemoryEntryInput = {
  /** The screen's own key for this save (a fresh one per Save), so a repeated Save writes once. */
  key: string;
  /** The entry being corrected; null for a new one. */
  entryId: string | null;
  kind: MemoryKind;
  body: string;
  aboutOn: string | null;
  /** Only a promise ("commitment") has a day it is due. */
  dueOn: string | null;
  studentId: string | null;
  sectionId: string | null;
  applicationId: string | null;
  staffId: string | null;
  sourcePlace: string | null;
};

/** Writes a new diary entry, or corrects one of the person's own. Answers the version's id. */
export async function saveMemoryEntry(slug: string, input: MemoryEntryInput): Promise<MemoryActionResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(input.key) || !idOrNull(input.entryId)) return { ok: false, error: words.refusals.try_again };
  if (!["note", "preference", "commitment"].includes(input.kind)) return { ok: false, error: words.refusals.kind };
  if (!dayOrNull(input.aboutOn) || !dayOrNull(input.dueOn)) return { ok: false, error: words.badDate };
  if (![input.studentId, input.sectionId, input.applicationId, input.staffId].every(idOrNull)) {
    return { ok: false, error: words.refusals.out_of_reach };
  }
  const body = checkBody(input.body);
  if (!body.ok) return body;

  const { supabase, schoolId } = g.actor;
  const result =
    input.entryId !== null
      ? await correctEntry(supabase, { entryId: input.entryId, key: input.key, body: body.value, aboutOn: input.aboutOn, dueOn: input.dueOn })
      : await remember(supabase, {
          schoolId,
          key: input.key,
          side: "staff",
          kind: input.kind,
          body: body.value,
          aboutOn: input.aboutOn,
          dueOn: input.dueOn,
          studentId: input.studentId,
          sectionId: input.sectionId,
          applicationId: input.applicationId,
          staffId: input.staffId,
          sourcePlace: place(input.sourcePlace),
        });
  if (!result.ok) return answer(result);
  copyLater(g.actor, "personal_memory", result.value);
  // A note, new or corrected, may hold a promise; a preference or a promise does not.
  if (input.kind === "note") promiseLater(g.actor, "personal_memory", result.value, body.value);
  revalidatePath("/[school]", "layout");
  return answer(result);
}

/** "Mark outdated": no longer true from a day (today when the screen sends today), or true again with null. */
export async function closeMemoryEntry(slug: string, entryId: string, until: string | null): Promise<Done> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(entryId)) return { ok: false, error: words.refusals.not_yours };
  if (!dayOrNull(until)) return { ok: false, error: words.badDate };
  const result = await closeEntry(g.actor.supabase, entryId, until);
  if (!result.ok) return { ok: false, error: words.refusals[result.refusal] };
  copyLater(g.actor, "personal_memory", entryId);
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** A promise done, or not done after all. */
export async function markCommitmentDone(slug: string, entryId: string, done: boolean): Promise<Done> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(entryId) || typeof done !== "boolean") return { ok: false, error: words.refusals.not_yours };
  const result = await markDone(g.actor.supabase, entryId, done);
  if (!result.ok) return { ok: false, error: words.refusals[result.refusal] };
  copyLater(g.actor, "personal_memory", entryId);
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * "Not promised": takes a promise Rahat picked up off the person's list for
 * good, every version, and its copies; Rahat never picks that note up again.
 */
export async function markNotAPromise(slug: string, entryId: string): Promise<Done> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(entryId)) return { ok: false, error: words.refusals.not_yours };
  const result = await notAPromise(g.actor.supabase, entryId);
  if (!result.ok) return { ok: false, error: result.refusal === "kind" ? words.notRahats : words.refusals[result.refusal] };
  const gone = result.value;
  after(() => removeCopies(memoryCopy(), gone));
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** Deletes one of the person's own diary entries for good, every version, and its copies. */
export async function forgetMemoryEntry(slug: string, entryId: string): Promise<Done> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(entryId)) return { ok: false, error: words.refusals.not_yours };
  const result = await forgetEntry(g.actor.supabase, entryId);
  if (!result.ok) return { ok: false, error: words.refusals[result.refusal] };
  const gone = result.value;
  after(() => removeCopies(memoryCopy(), gone));
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

export type RecordNoteInput = {
  key: string;
  /** The note being corrected; null for a new one. */
  noteId: string | null;
  body: string;
  aboutOn: string | null;
  /** Exactly one of these for a new note: the child or the application. */
  studentId: string | null;
  applicationId: string | null;
  sourcePlace: string | null;
};

/** Writes a note on record about a child or an application, or corrects the writer's own. */
export async function saveNoteOnRecord(slug: string, input: RecordNoteInput): Promise<MemoryActionResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(input.key) || !idOrNull(input.noteId)) return { ok: false, error: words.refusals.try_again };
  if (!dayOrNull(input.aboutOn)) return { ok: false, error: words.badDate };
  if (input.noteId === null && isUuid(input.studentId) === isUuid(input.applicationId)) {
    return { ok: false, error: words.refusals.about };
  }
  if (!idOrNull(input.studentId) || !idOrNull(input.applicationId)) return { ok: false, error: words.refusals.out_of_reach };
  const body = checkBody(input.body);
  if (!body.ok) return body;

  const { supabase, schoolId } = g.actor;
  const result =
    input.noteId !== null
      ? await correctRecordNote(supabase, { noteId: input.noteId, key: input.key, body: body.value, aboutOn: input.aboutOn })
      : await noteForRecord(supabase, {
          schoolId,
          key: input.key,
          body: body.value,
          aboutOn: input.aboutOn,
          studentId: input.studentId,
          applicationId: input.applicationId,
          sourcePlace: place(input.sourcePlace),
        });
  if (!result.ok) return answer(result);
  copyLater(g.actor, "record_notes", result.value);
  promiseLater(g.actor, "record_notes", result.value, body.value);
  tellLater(g.actor, result.value);
  revalidatePath("/[school]", "layout");
  return answer(result);
}

/** The writer marks their note on record no longer true from a day, or true again. */
export async function closeNoteOnRecord(slug: string, noteId: string, until: string | null): Promise<Done> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(noteId)) return { ok: false, error: words.refusals.not_yours };
  if (!dayOrNull(until)) return { ok: false, error: words.badDate };
  const result = await closeRecordNote(g.actor.supabase, noteId, until);
  if (!result.ok) return { ok: false, error: words.refusals[result.refusal] };
  copyLater(g.actor, "record_notes", noteId);
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * The child's Class teacher or the admin marks what Rahat told a family on
 * its own as "shouldn't have gone" (memory's idea B; who may press, Harsh,
 * 16 December 2026, migration 20261216130000). The
 * family keeps what they read; from then on Rahat asks the writer before
 * telling any family at this school (telling_should_not_have_gone(),
 * migration 20261111040000, with a line in the ledger). Marking it again
 * changes nothing.
 */
export async function markToldShouldNotHaveGone(slug: string, tellingId: string): Promise<Done> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(tellingId)) return { ok: false, error: NOTES_COPY.wrongRefused.not_direct };
  const result = await markTellingWrong(g.actor.supabase, tellingId);
  if (!result.ok) {
    const refusal = result.refusal;
    return {
      ok: false,
      error:
        refusal === "out_of_reach" || refusal === "not_yours"
          ? NOTES_COPY.wrongRefused.out_of_reach
          : refusal === "not_marker"
            ? NOTES_COPY.wrongRefused.not_marker
            : refusal === "not_direct" ? NOTES_COPY.wrongRefused.not_direct : words.refusals.try_again,
    };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** The school's admin removes a note on record, every version, and its copies. */
export async function removeNoteOnRecord(slug: string, noteId: string): Promise<Done> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(noteId)) return { ok: false, error: words.refusals.not_admin };
  const result = await removeRecordNote(g.actor.supabase, noteId);
  if (!result.ok) return { ok: false, error: words.refusals[result.refusal] };
  const gone = result.value;
  after(() => removeCopies(memoryCopy(), gone));
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * "Related" under one of the person's own entries on My memory (the memory
 * plan, pull request 8): up to three entries Supermemory finds alike, each
 * read again through the reader's own rules (lib/memory/operations.ts,
 * findRelated). Nothing found, or Supermemory unable to say, answers an
 * empty list: the screen says quietly that nothing related was found.
 */
export async function relatedNotes(slug: string, entryId: string, onRecord: boolean): Promise<{ ok: true; notes: NoteView[] } | { ok: false; error: string }> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(entryId) || typeof onRecord !== "boolean") return { ok: false, error: words.refusals.not_yours };
  const {
    data: { user },
  } = await g.actor.supabase.auth.getUser();
  if (!user) return { ok: false, error: words.signIn };
  try {
    const rows = await findRelated(g.actor.supabase, memoryCopy(), { schoolId: g.actor.schoolId, userId: user.id }, { id: entryId, onRecord });
    return { ok: true, notes: (rows ?? []).map(noteView) };
  } catch (error) {
    console.error("[memory] related failed:", error);
    return { ok: false, error: words.refusals.try_again };
  }
}
