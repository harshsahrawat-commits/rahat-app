/**
 * The read behind the principal's "CBSE circulars" tile on the home page
 * (lib/board-circulars/tile.ts; docs/board-circulars.md, "The principal's
 * tile"). For the principal as the database knows them (schools_i_principal(),
 * as the other tiles ask it) who receives the board's circulars, at a school
 * whose own board is CBSE; null for everyone else, so a non-CBSE school shows
 * no tile at all. The vice principal and the admin receive the circulars in
 * their lists and on the Board circulars page, without the tile.
 *
 * The circulars and "Waiting for you" are the request's own cached reads
 * (./circulars-read.ts, ./waiting.ts), so the tile costs only the school's
 * board and the watcher's last check. A failed read is said on the tile,
 * never shown as a count, and the home page still opens.
 *
 * Server-only.
 */

import { isCbse } from "@/lib/attendance-rules/setup";
import { readLastBoardCheck } from "@/lib/board-circulars/read";
import { circularsTile, type CircularsTile } from "@/lib/board-circulars/tile";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { RECEIVE_CODE, staffBoardCirculars } from "./circulars-read";
import { isThePrincipal } from "./cover/month-read";
import { staffWaiting } from "./waiting";

type Actor = Pick<StaffActor, "supabase" | "schoolId" | "role" | "codes">;

/** The tile for the principal of a CBSE school who receives the circulars, or null for anyone else. */
export async function readCircularsTile(actor: Actor, slug: string, today: string): Promise<CircularsTile | null> {
  if (actor.role !== "principal" || !actor.codes.includes(RECEIVE_CODE)) return null;
  try {
    if (!(await isThePrincipal(actor))) return null;
    const school = readData(await actor.supabase.from("schools").select("board").eq("id", actor.schoolId).maybeSingle());
    if (!isCbse(school?.board)) return null;
    const [circulars, waiting, lastCheck] = await Promise.all([staffBoardCirculars(slug), staffWaiting(slug), readLastBoardCheck(actor.supabase)]);
    if (!waiting) throw new Error("Waiting for you could not be read");
    return circularsTile(circulars, waiting.items, today, lastCheck);
  } catch (error) {
    console.error("[circulars tile] couldn't read the board's circulars:", error);
    return { failed: true };
  }
}
