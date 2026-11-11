/**
 * Rahat reads a new note on a child for the child's parents (memory's idea
 * B; decision 22, the owner's answer 6a of 9 November 2026; docs/memory.md,
 * section 8): once the writer's save is seen, the note is judged by
 * ./tell-parent.ts's checks, the judgement goes on record
 * (./tellings.ts, migration 20261111040000), and when the record says the
 * writer is to be asked, the writer finds "Tell Aarav Mehta's parents about
 * your note" in their "Waiting for you" (lib/agent/changes/tell-parent.ts).
 *
 * Who judges is TELL_PARENT_CHECKER: "jev" or "sonnet-low", whichever the
 * bank picked (`npm run tell-parent:bank`). Unset, or without that
 * contestant's key, no note is read and nothing is recorded, so nothing
 * changes until the bank has spoken.
 *
 * A note Rahat would send directly goes straight to the family only while
 * TELL_PARENT_DIRECT is "on", which is set once the bank has passed its gate
 * (no wrong direct send), and the record sends it only while the school's
 * direct sending is open: one "shouldn't have gone" closes it for good.
 * Otherwise it is put to the writer as a card, like any other. What the
 * family reads is the note's own words, which are what the checks judged.
 *
 * The note, the child and their Section are read with the writer's own
 * sign-in, so Rahat reads nothing they could not; only the record and the
 * card are written as Rahat's server. A note about an application, before
 * there is a child, is not read. What a note said is never logged.
 */

import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInIndia } from "@/lib/attendance/register";
import { JEV_MODEL, TELL_PARENT_CHECK_MODEL } from "@/lib/ai-models";
import { TELL_PARENT_TOOL, TELL_PARENT_WORDS, type TellParent } from "@/lib/agent/changes/tell-parent";
import { jevAsker } from "@/lib/jev/system-one";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { checkNote, claudeTellParentChecks, jevTellParentChecks, type NoteCase, type TellParentChecks, type TellParentClaude } from "./tell-parent";
import { judgementFrom, recordTelling, type Judgement, type TellingResult, type TellingState } from "./tellings";

type Db = SupabaseClient<Database>;

/** A note on a child, as the writer may read it. */
export type NoteToJudge = {
  noteId: string;
  /** The writer, who is asked on the card. */
  writerUserId: string;
  child: { id: string; name: string };
  /** The child's Section today ("4-A"), and its Class teacher by name; null when the child has no place today. */
  section: string | null;
  classTeacher: string | null;
  body: string;
};

/** Who wrote it: their name and their kind of account ("Teacher"), and whether they are the counsellor. */
export type NoteWriter = { name: string | null; kind: string | null; isCounsellor: boolean };

/** The writer's "Tell the parent?" card, as Rahat's server makes it. */
export type TellingCard = { userId: string; title: string; proposal: TellParent };

export type TellFlowDeps = {
  /** The note on a child, still current; null for an application's note, a replaced version, or one the writer cannot read. */
  read(noteId: string): Promise<NoteToJudge | null>;
  checks: TellParentChecks;
  /** Who is asked, for the record of a check that failed. */
  askedOf: string;
  /** Whether a note Rahat would send directly may go straight to the family (TELL_PARENT_DIRECT); the record checks the school's switch again. */
  direct: boolean;
  record(noteId: string, j: Judgement, send: boolean): Promise<TellingResult<{ id: string; state: TellingState }>>;
  offer(card: TellingCard): Promise<void>;
};

/** What became of the note: what the record says, or why it was not judged. */
export type TellFlowResult =
  | { judged: true; state: TellingState; tellingId: string; offered: boolean }
  | { judged: false; why: "not_a_child" | "not_recorded" };

/** Who wrote it, as the checks read it: "Ritu Sharma, Class teacher of 4-A". */
export function writerLine(note: Pick<NoteToJudge, "section" | "classTeacher">, writer: NoteWriter): string {
  const name = writer.name?.trim() || "A member of staff";
  if (note.section && note.classTeacher && writer.name && note.classTeacher.trim() === writer.name.trim()) {
    return `${name}, Class teacher of ${note.section}`;
  }
  return writer.kind?.trim() ? `${name}, ${writer.kind.trim()}` : name;
}

/** The note as the checks read it. */
export function noteCase(note: NoteToJudge, writer: NoteWriter): NoteCase {
  return {
    child: note.section ? `${note.child.name}, ${note.section}` : note.child.name,
    writer: writerLine(note, writer),
    writerIsCounsellor: writer.isCounsellor,
    note: note.body,
  };
}

/** At most 200 characters, as `rahat_cards_title_check` keeps a title. */
const titled = (title: string) => (title.length <= 200 ? title : `${title.slice(0, 199)}…`);

/** The writer's card for a telling Rahat offered: the note as written, and the same words for the family until they edit them. */
export function tellingCard(note: NoteToJudge, tellingId: string): TellingCard {
  return {
    userId: note.writerUserId,
    title: titled(TELL_PARENT_WORDS.titleFor(note.child.name)),
    proposal: { telling: tellingId, child: note.child, note: note.body, words: note.body },
  };
}

/**
 * Judges one note and records it: held back, sent straight to the family,
 * or offered to the writer with their card. A refusal the record expects (a
 * newer version already judged, the family already told about the note) is
 * quiet.
 */
export async function tellParentAbout(deps: TellFlowDeps, writer: NoteWriter, noteId: string): Promise<TellFlowResult> {
  const note = await deps.read(noteId);
  if (!note) return { judged: false, why: "not_a_child" };
  const result = await checkNote(deps.checks, noteCase(note, writer));
  const judgement = judgementFrom(result, deps.askedOf, note.body);
  if ("failed" in result) console.error("[tell-parent] the checks could not answer:", result.failed.slice(0, 200));
  const recorded = await deps.record(noteId, judgement, deps.direct && judgement.verdict === "direct");
  if (!recorded.ok) {
    if (recorded.refusal !== "replaced" && recorded.refusal !== "already_told") {
      console.error("[tell-parent] the judgement was not recorded:", recorded.refusal);
    }
    return { judged: false, why: "not_recorded" };
  }
  const { id, state } = recorded.value;
  if (state !== "offered") return { judged: true, state, tellingId: id, offered: false };
  await deps.offer(tellingCard(note, id));
  return { judged: true, state, tellingId: id, offered: true };
}

/** Whether Rahat may send a note straight to the family: TELL_PARENT_DIRECT is "on", once the bank has passed. */
export function tellParentDirect(env: Record<string, string | undefined> = process.env): boolean {
  return env.TELL_PARENT_DIRECT?.trim() === "on";
}

/** Who judges, from TELL_PARENT_CHECKER and its key, or null when nobody does. Made once per process. */
let judging: { checks: TellParentChecks; askedOf: string } | null | undefined;
export function tellParentChecker(env: Record<string, string | undefined> = process.env): { checks: TellParentChecks; askedOf: string } | null {
  if (judging !== undefined && env === process.env) return judging;
  const which = env.TELL_PARENT_CHECKER?.trim();
  let found: { checks: TellParentChecks; askedOf: string } | null = null;
  if (which === "jev") {
    // Nobody waits on the read, so it may take longer than a notice's.
    const asker = jevAsker(env, fetch, undefined, 20_000);
    if (asker) found = { checks: jevTellParentChecks(asker), askedOf: JEV_MODEL };
  } else if (which === "sonnet-low" && env.ANTHROPIC_API_KEY) {
    found = { checks: claudeTellParentChecks(new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) as unknown as TellParentClaude), askedOf: TELL_PARENT_CHECK_MODEL };
  }
  if (env === process.env) judging = found;
  return found;
}

/** The note on a child, read with the writer's own sign-in; null when it is not one Rahat judges. */
export async function readNoteToJudge(db: Db, schoolId: string, noteId: string): Promise<NoteToJudge | null> {
  const note = readData(
    await db
      .from("record_notes")
      .select("id, student_id, body, writer_user_id, replaced_at")
      .eq("id", noteId)
      .eq("school_id", schoolId)
      .maybeSingle(),
  );
  if (!note || !note.student_id || !note.writer_user_id || note.replaced_at) return null;
  const child = readData(await db.from("students").select("id, full_name").eq("id", note.student_id).eq("school_id", schoolId).maybeSingle());
  if (!child) return null;
  const place = (readData(await db.rpc("place_as_of", { s: schoolId, p_student: child.id, p_on: todayInIndia() })) ?? [])[0];
  return {
    noteId: note.id,
    writerUserId: note.writer_user_id,
    child: { id: child.id, name: child.full_name },
    section: place?.section ?? null,
    classTeacher: place?.class_teacher ?? null,
    body: note.body,
  };
}

/** The writer's kind of account by name ("Teacher"), read with their own sign-in; null when none. */
export async function readWriterKind(db: Db, staffId: string): Promise<string | null> {
  const staff = readData(await db.from("staff").select("kind_id").eq("id", staffId).maybeSingle());
  if (!staff?.kind_id) return null;
  const kind = readData(await db.from("staff_kinds").select("name").eq("id", staff.kind_id).maybeSingle());
  return kind?.name ?? null;
}

/** Rahat's server makes the writer's card: no question or chat behind it, so it shows in "Waiting for you" alone. */
export async function offerTellingCard(service: Db, schoolId: string, card: TellingCard): Promise<void> {
  const { error } = await service.from("rahat_cards").insert({
    school_id: schoolId,
    user_id: card.userId,
    side: "staff",
    tool: TELL_PARENT_TOOL,
    title: card.title,
    proposal: card.proposal,
    cannot_undo: true,
  });
  if (error) throw new Error(`the "Tell the parent?" card was not made: ${error.code ?? ""} ${error.hint ?? error.message}`);
}

/** The real dependencies: the writer's client reads, Rahat's server records and offers. */
export function tellFlowDeps(
  writerDb: Db,
  service: Db,
  schoolId: string,
  judge: { checks: TellParentChecks; askedOf: string },
  direct: boolean = tellParentDirect(),
): TellFlowDeps {
  return {
    read: (noteId) => readNoteToJudge(writerDb, schoolId, noteId),
    checks: judge.checks,
    askedOf: judge.askedOf,
    direct,
    record: (noteId, j, send) => recordTelling(service, noteId, j, send),
    offer: (card) => offerTellingCard(service, schoolId, card),
  };
}
