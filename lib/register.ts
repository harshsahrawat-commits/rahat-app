import { readData } from "@/lib/supabase/read-guard";
import type { createClient } from "@/lib/supabase/server";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type RegisterRow = {
  id: string;
  full_name: string;
  admission_no: string | null;
  division: string;
  verified_at: string | null;
};

// PostgREST caps a single response at the project's db-max-rows (1000 by
// default) and truncates SILENTLY, so one unpaged select is a lie at scale.
// This is the size we ASK for; the server may hand back fewer.
const PAGE_SIZE = 1000;

/**
 * The school-wide register, COMPLETE — every non-archived student, paged past
 * PostgREST's row cap. The register page renders its own count line from this
 * array ("N students on the register."), so a truncated read there is not a
 * missing tail: it is a confident wrong number about a school's own children.
 * Indian schools routinely exceed 1000 students, which is exactly where the
 * silent cap bites. Same paged-accumulate shape as the resolution lookup in
 * `lib/ingestion/resolve-document.ts` — both loops stop only on an EMPTY page
 * (see the termination paragraph below; a short page proves nothing).
 *
 * Ordering is `full_name` then `id`: the name ordering is the display order the
 * page has always had (Postgres collation governs it — never re-sorted in JS, so
 * Devanagari stays the database's business), and the `id` tiebreaker makes the
 * total order deterministic, without which duplicate names could shuffle between
 * pages and drop or repeat a row across the page boundary.
 *
 * Termination is CAP-AGNOSTIC, and deliberately so. Stopping at the first page
 * shorter than `PAGE_SIZE` assumes the server's own cap is at least PAGE_SIZE —
 * if the project's max-rows is set lower (say 500), every page comes back
 * "short" and the loop stops at the first one, reintroducing the exact silent
 * truncation this function exists to remove. So the cursor advances by the rows
 * actually RECEIVED and the loop stops only on an EMPTY page, which is correct
 * under any cap, at the cost of one extra round trip at the boundary.
 *
 * A query error THROWS (via {@link readData}) rather than returning what was
 * accumulated so far: the nearest error boundary (`app/[school]/error.tsx`)
 * renders the calm "couldn't load" state, and a half-read register never poses
 * as a whole one.
 */
export async function fetchRegisterRows(
  supabase: ServerSupabase,
  schoolId: string,
): Promise<RegisterRow[]> {
  const rows: RegisterRow[] = [];
  for (let from = 0; ; ) {
    const page =
      readData(
        await supabase
          .from("students")
          .select("id, full_name, admission_no, division, verified_at")
          .eq("school_id", schoolId)
          .is("archived_at", null)
          .order("full_name", { ascending: true })
          .order("id", { ascending: true })
          .range(from, from + PAGE_SIZE - 1),
      ) ?? [];
    if (page.length === 0) break;
    rows.push(...page);
    from += page.length;
  }
  return rows;
}
