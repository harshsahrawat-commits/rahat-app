/**
 * The family behind a parent's request routes (app/api/parent/requests):
 * the children the signed-in parent has confirmed, across every school, as
 * my_own_children() names them (migration 20261226040000), with each child's
 * school. The parent is a request's asker when it names one of them
 * (lib/requests/read.ts, sideOf), also a child whose admission was taken back
 * as entered in error (#1593); a new one is written only about a child
 * the parent's pages list now (childToWriteAbout). What the parent side
 * lists and opens is the family's own conversations alone, whatever else
 * the person reads at work (readFamilyRequests, readFamilyConversation).
 *
 * Also the answer every parent request route gives: private, never cached.
 */

import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { settingsFromRows } from "@/lib/settings/registry";
import { quietWarning } from "./quiet";
import { readConversation, readRequests, type Conversation, type Me, type RequestSummary } from "./read";

type Db = SupabaseClient<Database>;

export type FamilyChild = { id: string; schoolId: string; /** Whether the parent's pages list the child now: not once the admission was taken back as entered in error. */ onParentSide: boolean };

/** The parent's confirmed children with their schools, or the read's error. */
export async function readFamily(db: Db): Promise<{ ok: true; children: FamilyChild[] } | { ok: false; error: unknown }> {
  const own = await db.rpc("my_own_children");
  if (own.error) return { ok: false, error: own.error };
  return { ok: true, children: (own.data ?? []).map((c) => ({ id: c.student_id, schoolId: c.school_id, onParentSide: c.on_parent_side })) };
}

/** The parent's child a new message is about, or undefined when it is not one of theirs or their pages no longer list the child. */
export function childToWriteAbout(children: readonly FamilyChild[], id: string | null | undefined): FamilyChild | undefined {
  return children.find((c) => c.onParentSide && c.id.toLowerCase() === id?.toLowerCase());
}

/** Who the parent is, for telling their side of a request: no staff id, their children. */
export function familyMe(children: readonly FamilyChild[]): Me {
  return { staffId: null, childIds: new Set(children.map((c) => c.id)) };
}

/**
 * Whether the parent's family is one side of a conversation: a parent of
 * their child asked it, or it was written to their child's family. A parent
 * who also works at the school may read more through the same sign-in,
 * since the database lets them read what they hold as staff too
 * (requests_i_see()): Sanjay Shah's question to Ms Rao (teacher; Kabir's
 * mother) about Riya. That belongs on her staff side alone, so the parent
 * side drops it here (#1942).
 */
export function isTheFamilys(r: Pick<RequestSummary, "askerKind" | "askerStudentId" | "recipient">, me: Me): boolean {
  const child = r.askerKind === "family" ? r.askerStudentId : r.recipient?.kind === "family" ? r.recipient.studentId : null;
  return child !== null && me.childIds.has(child);
}

/**
 * The family's conversations with the school, for every list on the parent
 * side: Messages, Waiting for you, the bell and the Rahat bar. The database is
 * asked for those about their children, which finds both kinds (a family
 * writes only about its own child, and a message to a family names the child),
 * so the school's own closed ones never take the places of the family's among
 * the newest (readRequests).
 */
export async function readFamilyRequests(db: Db, schoolIds: readonly string[], me: Me): Promise<RequestSummary[]> {
  if (me.childIds.size === 0) return [];
  return (await readRequests(db, schoolIds, me, { aboutStudentIds: [...me.childIds] })).filter((r) => isTheFamilys(r, me));
}

/** One of the family's conversations, or null when it isn't theirs as a family, also one they may open on the staff side. */
export async function readFamilyConversation(db: Db, requestId: string, me: Me): Promise<Conversation | null> {
  const found = await readConversation(db, requestId, me);
  return found && isTheFamilys(found.request, me) ? found : null;
}

/** How long after sending the quiet-hours line still shows: it speaks of now. */
export const QUIET_LINE_MINUTES = 15;

/**
 * The quiet-hours line a parent sees just after sending (lib/requests/quiet.ts):
 * "It's after 9 pm, so Ritu Sharma will most likely see this after 6 am
 * tomorrow. It's sent." Null outside the hours, once the line is stale, and
 * when the settings could not be read: the message went either way.
 *
 * The hours are the school's own, read through the parent's own client with
 * family_quiet_hours() (migration 20261223040000, #707): a parent reads no
 * other setting of the school, since school_settings stays the staff's. No
 * value means the school kept Rahat's 9 pm to 6 am, and the same check as
 * the staff's settings decides what a stored value means (settingsFromRows).
 */
export async function familyQuietLine(db: Db, schoolId: string, sentAt: Date, recipient: string): Promise<string | null> {
  if (Date.now() - sentAt.getTime() > QUIET_LINE_MINUTES * 60_000) return null;
  const read = await db.rpc("family_quiet_hours", { p_school_id: schoolId });
  if (read.error) {
    console.error("[parent/requests] couldn't read the quiet hours for the sender's line:", read.error.message ?? "unknown error");
    return null;
  }
  const settings = settingsFromRows(read.data == null ? [] : [{ key: "quiet_hours", value: read.data }]);
  return quietWarning(sentAt, settings.quietHours, recipient);
}

/** Every parent response is private and uncacheable. */
export function parentJson(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}

/** A body that isn't JSON is a client that sent nothing usable. */
export async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await req.json();
    return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
