"use server";

/**
 * Wrong and Not useful on a child's memory page (the owner, 14 December
 * 2026): a member of staff who reads one of Rahat's lines repeating a note
 * marks it Wrong, which hides it for everyone and records who; a pattern line
 * marked Not useful is hidden for that person alone. The database decides who
 * may press either (child_note_line_wrongs and child_pattern_hides, migration
 * 20261214030000), so a refusal here only says it in words. The same holds
 * for "Shouldn't have gone" on a pattern line Rahat told the family on its
 * own (pattern_telling_should_not_have_gone(), migration 20261214070000).
 */

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { MEMORY_WORDS } from "@/lib/memory/words";
import { markPatternTellingWrong } from "@/lib/memory/pattern-tellings";

/** The two buttons' own refusal words: they save no note, so the note-writing words would not fit. */
const LINE_WORDS = {
  signIn: "Your sign-in has ended. Sign in again.",
  notStaff: "Only the school's staff can do this.",
};

type Done = { ok: true } | { ok: false; error: string };

const OUT_OF_REACH_LINE = "You can't read this line any more.";
const NOT_MARKER = "Only the child's Class teacher or the admin can mark this.";

async function signedIn(slug: string) {
  const result = await staffForAction(slug);
  if (result.ok) return result;
  return {
    ok: false as const,
    error: result.refusal === "sign_in" ? LINE_WORDS.signIn : result.refusal === "not_staff" ? LINE_WORDS.notStaff : MEMORY_WORDS.refusals.try_again,
  };
}

type Refused = { code?: string } | null;

/**
 * A refused press that was already made counts as done. The database refuses
 * a second Wrong with 42501, not a duplicate, because the line is already
 * hidden from everyone, and the same for a second Not useful; the first press
 * can still be read (supabase/rls.integration.test.ts, "A second Wrong...").
 */
async function refusal(error: Refused, alreadyDone: () => Promise<boolean>): Promise<Done | null> {
  if (!error) return null;
  if (error.code === "23505") return null;
  if (error.code === "42501") return (await alreadyDone()) ? null : { ok: false, error: OUT_OF_REACH_LINE };
  return { ok: false, error: MEMORY_WORDS.refusals.try_again };
}

/** Wrong: Rahat's line goes for everyone who reads the note. Pressing it twice changes nothing. */
export async function markRahatLineWrong(slug: string, lineId: string): Promise<Done> {
  if (!isUuid(lineId)) return { ok: false, error: OUT_OF_REACH_LINE };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  // staffForAction re-reads the signed-in user before anything is written.
  const db = g.actor.supabase;
  const { error } = await db.from("child_note_line_wrongs").insert({ line_id: lineId, school_id: g.actor.schoolId });
  const refused = await refusal(error, async () => {
    const seen = await db.from("child_note_line_wrongs").select("line_id").eq("line_id", lineId).limit(1);
    return !seen.error && (seen.data ?? []).length > 0;
  });
  if (refused) return refused;
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** Not useful: the pattern line goes for this person alone. Pressing it twice changes nothing. */
export async function hidePatternForMe(slug: string, patternId: string): Promise<Done> {
  if (!isUuid(patternId)) return { ok: false, error: OUT_OF_REACH_LINE };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  const db = g.actor.supabase;
  const { error } = await db.from("child_pattern_hides").insert({ pattern_id: patternId });
  // Only the person's own hides can be read, so a row found is their own.
  const refused = await refusal(error, async () => {
    const seen = await db.from("child_pattern_hides").select("pattern_id").eq("pattern_id", patternId).limit(1);
    return !seen.error && (seen.data ?? []).length > 0;
  });
  if (refused) return refused;
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

const NOT_DIRECT = "Only what Rahat told a family on its own can be marked here.";

/**
 * "Shouldn't have gone": the child's Class teacher or the admin, reading a
 * pattern line (Harsh, 16 December 2026; migration 20261216090000), marks
 * what Rahat told the family on its own as something that should not have
 * gone. The family keeps what they read; from then on Rahat tells no family
 * at this school on its own, notes included (a note goes to its writer, a
 * pattern line to the Class teacher), and the ledger keeps who marked it. Marking it again changes nothing.
 */
export async function markPatternToldShouldNotHaveGone(slug: string, tellingId: string): Promise<Done> {
  if (!isUuid(tellingId)) return { ok: false, error: OUT_OF_REACH_LINE };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  // staffForAction re-reads the signed-in user before anything is written.
  const result = await markPatternTellingWrong(g.actor.supabase, tellingId);
  if (!result.ok) {
    const r = result.refusal;
    return {
      ok: false,
      error:
        r === "out_of_reach" || r === "not_yours" ? OUT_OF_REACH_LINE : r === "not_marker" ? NOT_MARKER : r === "not_direct" ? NOT_DIRECT : MEMORY_WORDS.refusals.try_again,
    };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
