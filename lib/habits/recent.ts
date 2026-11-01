/**
 * Habits' two plain slots that guess nothing (capability 4, docs/habits-plan.md,
 * section 2, "Recent" and "Remembered choices"; decision 7: they need no
 * month): "Recent", the records of one kind the person opened last, and "Last
 * opened", the one card in a picker they opened last.
 *
 * Both are read from the person's own visits (habit_visits, written by the
 * recorder after a page is on screen), which row-level security limits to
 * their own rows while they are current staff of the school; the admin reads
 * nobody else's. They answer ids only. The page that shows them reads the
 * records through its own reads, so a record the person can no longer read is
 * dropped when the page is drawn, and the list keeps the order of the visits.
 * A child taken out of Recent ("Remove") stays out until the person opens it
 * again (remove_from_recent() and record_visit()).
 *
 * A failed read throws (readData), like every read behind a page.
 *
 * Server-only.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import type { SubjectKind } from "./screens";

type Db = SupabaseClient<Database>;

/** How many records a Recent list shows: the plan's "about five to ten". */
export const RECENT_LIMIT = 6;

/**
 * How many of the person's latest visits Recent looks through. Enough for a
 * week of a busy teacher's opening the same few records; a record opened
 * longer ago than that is in the list below anyway.
 */
const VISITS_LOOKED_AT = 200;

/**
 * The records of one kind the person opened last, newest first, each once,
 * leaving out those they took out of Recent. `screens`, when given, counts
 * only visits to those screens: the chooser's Recent counts a Section's
 * register, not its marks.
 */
export async function readRecent(
  db: Db,
  schoolId: string,
  kind: SubjectKind,
  options: { screens?: readonly string[]; limit?: number } = {},
): Promise<string[]> {
  const limit = options.limit ?? RECENT_LIMIT;
  let visits = db
    .from("habit_visits")
    .select("subject_id")
    .eq("school_id", schoolId)
    .eq("subject_kind", kind)
    .order("visited_at", { ascending: false })
    .limit(VISITS_LOOKED_AT);
  if (options.screens) visits = visits.in("screen", [...options.screens]);
  const [seen, removed] = await Promise.all([
    visits,
    db
      .from("habit_arrangement")
      .select("key")
      .eq("school_id", schoolId)
      .eq("kind", "recent_removed")
      .like("key", `${kind}:%`)
      .is("ended_at", null),
  ]);
  const out = new Set((readData(removed) ?? []).map((r) => r.key.slice(kind.length + 1)));
  const ids: string[] = [];
  for (const row of readData(seen) ?? []) {
    const id = row.subject_id;
    if (!id || out.has(id) || ids.includes(id)) continue;
    ids.push(id);
    if (ids.length >= limit) break;
  }
  return ids;
}

/**
 * Which of a picker's screens the person opened last, and about what: the
 * card the picker marks "Last opened". Null when they have opened none.
 */
export async function readLastOpened(
  db: Db,
  schoolId: string,
  screens: readonly string[],
): Promise<{ screen: string; subjectId: string } | null> {
  const rows = readData(
    await db
      .from("habit_visits")
      .select("screen, subject_id")
      .eq("school_id", schoolId)
      .in("screen", [...screens])
      .not("subject_id", "is", null)
      .order("visited_at", { ascending: false })
      .limit(1),
  );
  const last = rows?.[0];
  return last?.subject_id ? { screen: last.screen, subjectId: last.subject_id } : null;
}

/** Recent ids put in order, keeping only those a page could read: the rest are dropped. */
export function inRecentOrder<T>(ids: readonly string[], found: ReadonlyMap<string, T>): T[] {
  const out: T[] = [];
  for (const id of ids) {
    const item = found.get(id);
    if (item !== undefined) out.push(item);
  }
  return out;
}
