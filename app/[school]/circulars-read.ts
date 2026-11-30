/**
 * The board's circulars of the signed-in member of staff, read once a
 * request for "Waiting for you", "For your information" and the Board
 * circulars page (lib/board-circulars/read.ts, items.ts). Only someone who
 * holds "Receive the board's circulars" reads them; row-level security says
 * the same and also asks that the school's board be CBSE (boards_i_follow()),
 * but for all the person's schools, so this school's own board is asked too.
 * Waiting items can be due up to a year after the circular, so a year is read.
 * A failed read throws, as every page read does.
 *
 * Server-only.
 */

import { cache } from "react";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import { readSchoolBoardCirculars, type BoardCircular } from "@/lib/board-circulars/read";
import { staffForPage } from "@/lib/school/staff-actor";

export const RECEIVE_CODE = "circulars.receive";

/** The person's circulars of the last year, the newest first; empty for someone who does not receive them. */
export const staffBoardCirculars = cache(async (slug: string): Promise<BoardCircular[]> => {
  const actor = await staffForPage(slug);
  if (!actor || !actor.codes.includes(RECEIVE_CODE)) return [];
  return readSchoolBoardCirculars(actor.supabase, actor.schoolId, { since: `${addDays(todayInIndia(), -365)}T00:00:00+05:30` });
});

/**
 * The circulars for the home page's lists ("Waiting for you", "For your
 * information"): a failed read leaves them out and says it failed, so the
 * rest of the home page still opens and "For your information" says the
 * circulars couldn't be read (#1133). The Board circulars page and the
 * principal's tile read staffBoardCirculars() and say a failure their own way.
 */
export const staffBoardCircularsForLists = cache(async (slug: string): Promise<{ circulars: BoardCircular[]; failed: boolean }> => {
  try {
    return { circulars: await staffBoardCirculars(slug), failed: false };
  } catch (error) {
    console.error("[home] couldn't read the board's circulars:", error);
    return { circulars: [], failed: true };
  }
});
