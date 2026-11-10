/**
 * The server's half of a parent's diary card (./parent-diary.ts holds the
 * card's pure half): carrying out the version the parent approved, and
 * undoing it. It does what the parent's own Save on My memory does (POST
 * /api/parent/memory): remember(), under the parent's own sign-in, keyed
 * by the card so a repeated Approve writes one entry, then the copy in
 * Supermemory once the answer is sent. Undo is Delete on My memory
 * (DELETE /api/parent/memory/[entryId]), unless the entry was changed since.
 *
 * The staff side's changes are in ./carry-out.ts. A parent's card is decided
 * only through the parent card route (lib/agent/parent-card-route.ts), whose
 * runtime knows the parent's own changes alone (this one, and a message to
 * the school, ./parent-messages-run.ts), so a parent's card can never carry
 * out a staff change, nor a staff card one of these.
 *
 * The actions are handed in, so the tests run without a database.
 */

import { after } from "next/server";
import { copyAfterWrite, forgetEntry, memoryCopy, remember, removeCopies, type CopiesToRemove } from "@/lib/memory/operations";
import { MEMORY_WORDS } from "@/lib/memory/words";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { PARENT_DIARY_TOOL, ParentNote, parentDiarySummary } from "./parent-diary";
import { PARENT_MESSAGE_TOOL, PARENT_REPLY_TOOL } from "./parent-messages";
import { parentMessageRuntime, parentReplyRuntime } from "./parent-messages-run";

export type ParentDiaryActions = {
  remember: typeof remember;
  forget: typeof forgetEntry;
  /** The entry as it is now, or null when it is gone. */
  read(db: ServerSupabase, entryId: string): Promise<{ body: string; kind: string; student_id: string | null; replaced_at: string | null; until_on: string | null } | null>;
  /** The copy in Supermemory of a new entry, once the answer is sent. */
  copy(db: ServerSupabase, entryId: string, schoolId: string): void;
  /** Its copies taken out of Supermemory, once the answer is sent. */
  uncopy(gone: CopiesToRemove): void;
};

const REAL_PARENT_DIARY: ParentDiaryActions = {
  remember,
  forget: forgetEntry,
  read: async (db, entryId) =>
    readData(await db.from("personal_memory").select("body, kind, student_id, replaced_at, until_on").eq("id", entryId).maybeSingle()),
  copy: (db, entryId, schoolId) => after(() => copyAfterWrite(db, memoryCopy(), { table: "personal_memory", ids: [entryId], schoolId })),
  uncopy: (gone) => after(() => removeCopies(memoryCopy(), gone)),
};

const str = (v: unknown) => (typeof v === "string" ? v : null);

/** A parent's diary card at one school: the only change a parent's Rahat carries out. */
export function parentDiaryRuntime(schoolId: string, actions: ParentDiaryActions = REAL_PARENT_DIARY): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const note = ParentNote.safeParse(final);
      if (!note.success) return { ok: false, reason: "not_valid", words: "The words were not right." };
      const { words, kind, child } = note.data;
      const saved = await actions.remember(ctx.db, {
        schoolId,
        key: ctx.cardId,
        side: "parent",
        kind,
        body: words,
        aboutOn: null,
        dueOn: null,
        studentId: child?.id ?? null,
        sectionId: null,
        applicationId: null,
        staffId: null,
        sourcePlace: "Ask Rahat",
      });
      if (!saved.ok) return { ok: false, reason: saved.refusal, words: MEMORY_WORDS.refusals[saved.refusal] };
      actions.copy(ctx.db, saved.value, schoolId);
      return {
        ok: true,
        summary: parentDiarySummary(note.data),
        before: null,
        after: { entryId: saved.value, kind, words, childId: child?.id ?? null },
        undoWith: { forget: saved.value },
      };
    },

    async undo(change, ctx) {
      const entryId = str(change.undoWith?.forget);
      if (!entryId || !change.after) return { ok: false, words: "Rahat can't find what it wrote." };
      const now = await actions.read(ctx.db, entryId);
      // Gone already, corrected, closed or changed: left as it is.
      if (
        !now ||
        now.replaced_at !== null ||
        now.until_on !== null ||
        now.body !== str(change.after.words) ||
        now.kind !== str(change.after.kind) ||
        (now.student_id ?? null) !== (str(change.after.childId) ?? null)
      ) {
        return { ok: true, outcome: "changed_since" };
      }
      const gone = await actions.forget(ctx.db, entryId);
      if (!gone.ok) return { ok: false, words: MEMORY_WORDS.refusals[gone.refusal] };
      actions.uncopy(gone.value);
      return { ok: true, outcome: "undone" };
    },
  };
}

/**
 * The parent side's changes, by the name a card keeps, at the card's school:
 * their diary, and a message to the school or a reply on a conversation
 * (./parent-messages-run.ts, capability 3, R11).
 */
export function parentChangeRuntime(schoolId: string): (tool: string) => ChangeRuntime | null {
  return (tool) => {
    if (tool === PARENT_DIARY_TOOL) return parentDiaryRuntime(schoolId);
    if (tool === PARENT_MESSAGE_TOOL) return parentMessageRuntime(schoolId);
    if (tool === PARENT_REPLY_TOOL) return parentReplyRuntime();
    return null;
  };
}
