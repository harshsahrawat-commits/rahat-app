import { after } from "next/server";
import { closeEntry, copyAfterWrite, correctEntry, forgetEntry, memoryCopy, removeCopies } from "@/lib/memory/operations";
import { MEMORY_WORDS } from "@/lib/memory/words";
import { checkedBody, isUuid, json, optionalDay, parentSession, readBody, refusalResponse, text } from "@/lib/memory/parent-api";

export const runtime = "nodejs";

/**
 * One of a parent's own diary entries (see app/api/parent/memory/route.ts).
 *
 * PATCH — body `{ action: "correct", key, body, aboutOn? }` writes a new
 * version with the new words (the old one is kept, marked corrected), and
 * answers the new version's id; `{ action: "close", until }` marks it no
 * longer true from that day, or true again with `until: null`.
 *
 * DELETE — deletes the entry for good, every version of it, and its copies in
 * Supermemory after the answer.
 *
 * Only the entry's owner can do either: the database refuses anyone else's
 * entry as "not yours", whether it exists or not.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ entryId: string }> }) {
  const gate = await parentSession(req);
  if (!gate.ok) return gate.response;
  const { entryId } = await params;
  if (!isUuid(entryId)) return json({ ok: false, error: MEMORY_WORDS.refusals.not_yours }, 404);
  const body = await readBody(req);
  const db = gate.session.supabase;

  const action = text(body, "action");
  if (action === "close") {
    const until = optionalDay(body, "until");
    if (until === undefined) return json({ ok: false, error: MEMORY_WORDS.badDate }, 400);
    const result = await closeEntry(db, entryId, until);
    if (!result.ok) return refusalResponse(gate.session, result.refusal);
    after(() => copyLaterFor(db, entryId));
    return json({ ok: true, id: entryId });
  }
  if (action === "correct") {
    const key = text(body, "key");
    const aboutOn = optionalDay(body, "aboutOn");
    if (!isUuid(key)) return json({ ok: false, error: MEMORY_WORDS.refusals.try_again }, 400);
    if (aboutOn === undefined) return json({ ok: false, error: MEMORY_WORDS.badDate }, 400);
    const words = checkedBody(body);
    if (!words.ok) return words.response;
    const result = await correctEntry(db, { entryId, key, body: words.value, aboutOn, dueOn: null });
    if (!result.ok) return refusalResponse(gate.session, result.refusal);
    const id = result.value;
    after(() => copyLaterFor(db, id));
    return json({ ok: true, id });
  }
  return json({ ok: false, error: MEMORY_WORDS.refusals.try_again }, 400);
}

export async function DELETE(req: Request, { params }: { params: Promise<{ entryId: string }> }) {
  const gate = await parentSession(req);
  if (!gate.ok) return gate.response;
  const { entryId } = await params;
  if (!isUuid(entryId)) return json({ ok: false, error: MEMORY_WORDS.refusals.not_yours }, 404);
  const result = await forgetEntry(gate.session.supabase, entryId);
  if (!result.ok) return refusalResponse(gate.session, result.refusal);
  const gone = result.value;
  after(() => removeCopies(memoryCopy(), gone));
  return json({ ok: true });
}

/** The copy of a version, at the school its row names. */
async function copyLaterFor(db: Parameters<typeof copyAfterWrite>[0], id: string) {
  const row = await db.from("personal_memory").select("school_id").eq("id", id).maybeSingle();
  if (row.error || !row.data) return;
  await copyAfterWrite(db, memoryCopy(), { table: "personal_memory", ids: [id], schoolId: row.data.school_id });
}
