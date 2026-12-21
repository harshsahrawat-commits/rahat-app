/**
 * The reads behind School rules (audit F-045): the rulebook lines the person
 * may read, through their own session, so the database's read rule decides
 * which (school_rulebook_read, rulebook_line_is_mine(), migration
 * 20261209030000); and, for the admin, the school's kinds of staff account
 * and the responsibilities by name, which say who each line is for and what
 * she may choose instead (./view.ts, whoForFromRows).
 *
 * A failed read throws (readData), so the page shows its error and never an
 * empty rulebook it did not read. Server-only.
 */

import type { WhoFor } from "@/lib/adapting/who-for";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { whoForFromRows, type RulebookRow } from "./view";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** Every line of the school's rulebook the person reads, in the order they were added. */
export async function readRulebookRows(supabase: ServerSupabase, schoolId: string): Promise<RulebookRow[]> {
  return (
    readData(
      await supabase
        .from("school_rulebook")
        .select("id, place, words, applied_words, for_kind, for_code, changed_at, removed_at")
        .eq("school_id", schoolId)
        .order("added_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(1000),
    ) ?? []
  );
}

/**
 * For the admin: what a line can be for (school_who_for()'s list), and the
 * name of every kind of account the school has had, so a line for a kind
 * retired since is still named.
 */
export async function readWhoFor(supabase: ServerSupabase, schoolId: string): Promise<{ whoFor: WhoFor; kindNames: Map<string, string> }> {
  const [kinds, vocab] = await Promise.all([
    supabase.from("staff_kinds").select("id, name, status").eq("school_id", schoolId),
    supabase
      .from("vocab")
      .select("code, label, sort_order, archived_at, school_id")
      .eq("domain", "responsibility")
      .or(`school_id.is.null,school_id.eq.${schoolId}`),
  ]);
  const kindRows = readData(kinds) ?? [];
  return {
    whoFor: whoForFromRows(kindRows, readData(vocab) ?? [], schoolId),
    kindNames: new Map(kindRows.map((k) => [k.id, k.name])),
  };
}
