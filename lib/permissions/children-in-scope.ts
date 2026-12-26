/**
 * Which of a few children a code of the signed-in person reaches, for a page
 * or a tool that has them in hand: the database's own answer
 * (children_in_scope()), never worked out again from the person's Sections,
 * which would leave out a child she teaches in a group.
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import type { PermissionCode } from "./catalogue";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** The most rows one read answers (max_rows, supabase/config.toml, as on hosted). */
export const SCOPE_PAGE = 1000;

/**
 * Of these children, the ones the code reaches. A principal's reach can be
 * more than one read answers, so the list is read a page at a time until a
 * page comes back short. Pages of a list that has no order of its own can
 * shift between reads, so once there was more than one page, a child not seen
 * in them is asked about by itself (`one`, the same rule for one child), and
 * none is wrongly left out.
 */
export async function childrenInScope(
  db: ServerSupabase,
  code: PermissionCode,
  ids: readonly string[],
  one: (id: string) => Promise<boolean>,
): Promise<Set<string>> {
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
    const unseen = [...asked].filter((id) => !mine.has(id));
    const reached = await Promise.all(unseen.map(one));
    unseen.forEach((id, i) => {
      if (reached[i]) mine.add(id);
    });
  }
  return mine;
}
