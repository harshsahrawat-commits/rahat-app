/**
 * The reads behind Board registration (page.tsx): the school's board, and for
 * a CBSE school one row a Section of Classes 9 to 12 with the children the
 * person admits (board_registration(), 20261225040000), which also says which
 * details of them the person may read. A failed read throws to the "Couldn't
 * load this." screen, never an empty page posing as nothing to do.
 *
 * Server-only.
 */

import { isCbse } from "@/lib/attendance-rules/setup";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { boardSections, forThisSession, type BoardSection, type BoardSectionRow } from "./rows";

export type BoardRegistration = {
  /** Whether the school's board is CBSE; at any other nothing is read. */
  cbse: boolean;
  /** The first and last day Rahat asks families, YYYY-MM-DD, and whether this session's are over, so these are next session's; null when there is no child to show. */
  days: { from: string; until: string; over: boolean } | null;
  sections: BoardSection[];
};

export async function readBoardRegistration(actor: Pick<StaffActor, "supabase" | "schoolId">): Promise<BoardRegistration> {
  const { supabase, schoolId } = actor;
  const school = readData(await supabase.from("schools").select("board, current_session_id").eq("id", schoolId).maybeSingle());
  if (!isCbse(school?.board)) return { cbse: false, days: null, sections: [] };

  // `children` is the function's own jsonb, one object a child, as BoardChildRow spells it.
  const rows = (readData(await supabase.rpc("board_registration", { p_school: schoolId })) ?? []) as unknown as BoardSectionRow[];
  if (rows.length === 0) return { cbse: true, days: null, sections: [] };
  const [names, session] = await Promise.all([
    supabase
      .from("sections")
      .select("id, name, class_levels(name, short_name, sort_order)")
      .eq("school_id", schoolId)
      .in("id", rows.map((r) => r.section_id)),
    // The rows are this session's children, so there is one.
    supabase.from("academic_sessions").select("ends_on").eq("school_id", schoolId).eq("id", school!.current_session_id!).single(),
  ]);
  const { over, rows: shown } = forThisSession(rows, readData(session)!.ends_on);
  return { cbse: true, days: { from: rows[0].asks_from, until: rows[0].asks_until, over }, sections: boardSections(shown, readData(names) ?? []) };
}
