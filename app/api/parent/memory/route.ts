import { after } from "next/server";
import { aboutChild, copyAfterWrite, listMyMemory, memoryCopy, remember } from "@/lib/memory/operations";
import { MEMORY_WORDS } from "@/lib/memory/words";
import { checkedBody, isUuid, json, optionalDay, optionalId, parentSession, readBody, refusalResponse, text } from "@/lib/memory/parent-api";

export const runtime = "nodejs";

/**
 * A parent's own memory at a school (the memory plan, decision 5: parents keep
 * notes and preferences, private to them; they never see the shared file on
 * their child, decision 1). The staff side's twins are in
 * app/actions/memory.ts. The database holds every rule (migration
 * 20261031120000): a parent keeps a diary at a school where they have a
 * confirmed child, and writes about one of their own children or nothing.
 *
 * GET /api/parent/memory?schoolId=…[&all=1] — the parent's diary there,
 * newest first: the current version of each entry, or every version with all.
 * GET /api/parent/memory?schoolId=…&studentId=… — the parent's own entries
 * about one of their children.
 *
 * POST /api/parent/memory — a new entry. Body `{ schoolId, key, kind, body,
 * aboutOn?, studentId? }`: key is the screen's own id for this save, so a
 * repeated Save writes one entry; kind is "note" or "preference"; aboutOn is
 * the day it is about (today in India when left out). Answers `{ ok, id }`.
 * The copy in Supermemory is sent after the answer, and its failure never
 * fails the save. Corrections, closing and deleting are on
 * /api/parent/memory/[entryId].
 */
export async function GET(req: Request) {
  const gate = await parentSession(req);
  if (!gate.ok) return gate.response;
  const url = new URL(req.url);
  const schoolId = url.searchParams.get("schoolId") ?? "";
  const studentId = url.searchParams.get("studentId");
  if (!isUuid(schoolId) || (studentId !== null && !isUuid(studentId))) {
    return json({ ok: false, error: MEMORY_WORDS.refusals.not_member }, 400);
  }

  try {
    const db = gate.session.supabase;
    if (studentId !== null) {
      const entries = await aboutChild(db, schoolId, studentId);
      return json({ ok: true, entries });
    }
    const entries = await listMyMemory(db, schoolId, "parent", url.searchParams.get("all") === "1");
    return json({ ok: true, entries });
  } catch (error) {
    console.error("[parent/memory] read failed:", error);
    return json({ ok: false, error: MEMORY_WORDS.refusals.try_again }, 502);
  }
}

export async function POST(req: Request) {
  const gate = await parentSession(req);
  if (!gate.ok) return gate.response;
  const body = await readBody(req);
  const schoolId = text(body, "schoolId");
  const key = text(body, "key");
  const kind = text(body, "kind");
  const aboutOn = optionalDay(body, "aboutOn");
  const studentId = optionalId(body, "studentId");
  if (!isUuid(schoolId) || !isUuid(key)) return json({ ok: false, error: MEMORY_WORDS.refusals.try_again }, 400);
  if (kind !== "note" && kind !== "preference") return json({ ok: false, error: MEMORY_WORDS.refusals.kind }, 400);
  if (aboutOn === undefined) return json({ ok: false, error: MEMORY_WORDS.badDate }, 400);
  if (studentId === undefined) return json({ ok: false, error: MEMORY_WORDS.refusals.out_of_reach }, 403);
  const words = checkedBody(body);
  if (!words.ok) return words.response;

  const db = gate.session.supabase;
  const result = await remember(db, {
    schoolId,
    key,
    side: "parent",
    kind,
    body: words.value,
    aboutOn,
    dueOn: null,
    studentId,
    sectionId: null,
    applicationId: null,
    staffId: null,
    sourcePlace: text(body, "sourcePlace").trim().slice(0, 200) || null,
  });
  if (!result.ok) return refusalResponse(gate.session, result.refusal);
  const id = result.value;
  after(() => copyAfterWrite(db, memoryCopy(), { table: "personal_memory", ids: [id], schoolId }));
  return json({ ok: true, id });
}
