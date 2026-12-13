/**
 * The read behind the principal's "CBSE circulars" tile on the home page
 * (lib/board-circulars/tile.ts; docs/board-circulars.md, "The principal's
 * tile"). For the principal as the database knows them (schools_i_principal(),
 * as the other tiles ask it) who receives the board's circulars, at a school
 * whose own board is CBSE; null for everyone else, so a non-CBSE school shows
 * no tile at all. The admin has the tile too, as she has every tile the
 * principal has (Harsh, 13 December 2026); the vice principal receives the
 * circulars in their lists and on the Board circulars page, without it.
 *
 * Whether the person receives the board's circulars today is the database's
 * answer (boards_i_follow(), which also asks that their joining day has
 * come); since it answers for all their schools, this school's own board and
 * the tick are asked too, as the side menu asks them (./menu-reach.ts).
 * The circulars, "Waiting for you" and "For your information" are the
 * request's own cached reads (./circulars-read.ts, ./waiting.ts,
 * ./information.ts), so the tile costs only those checks and the watcher's
 * last check. A failed read is said on the tile,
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
import { isAdminRole } from "@/lib/roles";
import { seesTheSchoolAtAGlance } from "./cover/month-read";
import { staffInformation } from "./information";
import { staffWaiting } from "./waiting";

type Actor = Pick<StaffActor, "supabase" | "schoolId" | "role" | "codes">;

/** The tile for the principal or the admin of a CBSE school who receives the circulars, or null for anyone else. */
export async function readCircularsTile(actor: Actor, slug: string, today: string): Promise<CircularsTile | null> {
  if ((!isAdminRole(actor.role) && actor.role !== "principal") || !actor.codes.includes(RECEIVE_CODE)) return null;
  try {
    if (!(await seesTheSchoolAtAGlance(actor))) return null;
    const [school, boards] = await Promise.all([
      actor.supabase.from("schools").select("board").eq("id", actor.schoolId).maybeSingle().then(readData),
      actor.supabase.rpc("boards_i_follow").then(readData),
    ]);
    if (!isCbse(school?.board) || (boards ?? []).length === 0) return null;
    const [circulars, waiting, information, lastCheck] = await Promise.all([staffBoardCirculars(slug), staffWaiting(slug), staffInformation(slug), readLastBoardCheck(actor.supabase)]);
    if (!waiting || !information) throw new Error("Waiting for you or For your information could not be read");
    return circularsTile(circulars, waiting.items, information.items, today, lastCheck);
  } catch (error) {
    console.error("[circulars tile] couldn't read the board's circulars:", error);
    return { failed: true };
  }
}
