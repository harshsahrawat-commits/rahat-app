/**
 * Of some children, the ones the signed-in person holds an ability for: the
 * diary asks it about writing (lib/agent/tools/diary.ts), and next year's
 * Sections about opening published marks (app/[school]/next-year/read.ts).
 * The database decides (children_in_scope); this only reads its answer whole.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";

/** The most rows one read answers (max_rows, supabase/config.toml, as on hosted). */
export const SCOPE_PAGE = 1000;

/**
 * Of these children, the ones children_in_scope(code) holds. A principal's
 * reach can be more than one read answers, so the list is read a page at a
 * time until a page comes back short. The function returns bare ids, which
 * the API cannot order, and pages without an order can shift between reads:
 * so once there was more than one page, a child not seen in them is asked
 * about by itself (codes_for_child, the same rule for one child), and none
 * is wrongly left out.
 */
export async function childrenIReach(db: SupabaseClient<Database>, schoolId: string, code: string, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const asked = new Set(ids);
  const mine = new Set<string>();
  let paged = false;
  for (let from = 0; ; from += SCOPE_PAGE) {
    const page = readData(await db.rpc("children_in_scope", { p_code: code }).range(from, from + SCOPE_PAGE - 1)) ?? [];
    for (const id of page) if (asked.has(id)) mine.add(id);
    if (page.length < SCOPE_PAGE) break;
    paged = true;
    if (mine.size === asked.size) break;
  }
  if (paged) {
    const unseen = ids.filter((id) => !mine.has(id));
    const codes = await Promise.all(unseen.map(async (id) => readData(await db.rpc("codes_for_child", { s: schoolId, p_student: id })) ?? []));
    unseen.forEach((id, i) => {
      if (codes[i]!.includes(code)) mine.add(id);
    });
  }
  return mine;
}
