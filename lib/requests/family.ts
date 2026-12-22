/**
 * The family behind a parent's request routes (app/api/parent/requests):
 * the children the signed-in parent has confirmed, across every school, as
 * my_own_children() names them (migration 20261226040000), with each child's
 * school. The parent is a request's asker when it names one of them
 * (lib/requests/read.ts, sideOf), also a child whose admission was taken back
 * as entered in error (#1593); a new one is written only about a child
 * the parent's pages list now (childToWriteAbout).
 *
 * Also the answer every parent request route gives: private, never cached.
 */

import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { settingsFromRows } from "@/lib/settings/registry";
import { quietWarning } from "./quiet";
import type { Me } from "./read";

type Db = SupabaseClient<Database>;

export type FamilyChild = { id: string; schoolId: string; /** Whether the parent's pages list the child now: not once the admission was taken back as entered in error, or long after the child left. */ onParentSide: boolean };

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
