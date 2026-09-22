/**
 * Reads the Subjects pages share. Server-only (it uses the request's Supabase
 * client); the rules applied to what it reads live in logic.ts.
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import type { TaughtRow } from "./logic";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type TaughtRowInSession = TaughtRow & { session_id: string };

const PAGE_SIZE = 1000;

/**
 * The school's "subjects taught in each Class" rows, for one session or for
 * all of them, read page by page. The API returns at most 1,000 rows a request
 * (max_rows in supabase/config.toml), and a school with fifteen Classes and
 * fifteen subjects passes that in its fifth session; a list cut short would
 * offer Remove for a subject that is still taught. So, as in lib/register.ts,
 * the loop moves on by the rows actually received and stops only at an empty
 * page, which is right whatever the cap. A failed read throws (readData) to the
 * set-up area's "couldn't load" screen, never a half list.
 */
export async function readTaughtRows(
  supabase: ServerSupabase,
  schoolId: string,
  sessionId?: string,
): Promise<TaughtRowInSession[]> {
  const rows: TaughtRowInSession[] = [];
  for (let from = 0; ; ) {
    let query = supabase
      .from("class_subjects")
      .select("id, session_id, class_level_id, subject_id, taught_to, choice_block")
      .eq("school_id", schoolId);
    if (sessionId) query = query.eq("session_id", sessionId);
    const page = readData(await query.order("id", { ascending: true }).range(from, from + PAGE_SIZE - 1)) ?? [];
    if (page.length === 0) break;
    rows.push(...page);
    from += page.length;
  }
  return rows;
}
