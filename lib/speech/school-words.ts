/**
 * The school's own words, told to Sarvam after the names on the page, so a
 * subject, a Class or a test the school names its own way ("EVS", "UKG",
 * "UT-2", "Sanskrit") comes back spelt as the school spells it (#1550's
 * idea 1, taken into the voice lane by the coordinator on 22 December 2026:
 * "the school's own words given to Sarvam, no personal details added").
 *
 * Only three tables are read, the school's subjects, its Classes and its
 * tests, and only their names: never a child, a family or a member of staff.
 * They are read as the person speaking, so row-level security gives back
 * only what that person can already see. A failed read is the caller's to
 * log; the person is still heard (lib/speech/hear.ts).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/** Sarvam takes 50 terms; "Rahat" and the page's names come first, so the school's words never need more. */
export const MAX_SCHOOL_WORDS = 49;

/** How long a person's school words are kept before they are read again: a new subject or test reaches Sarvam within it. */
const KEEP_MS = 10 * 60_000;

/** The most people's words kept at once on one server, so the store cannot grow without end. */
const MAX_KEPT = 500;

/** The newest tests a school has given, read for their names; older ones are seldom spoken of. */
const TESTS_READ = 200;

function words(...lists: (string | null | undefined)[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const raw of list) {
      const word = (raw ?? "").trim().replace(/\s+/g, " ");
      const key = word.toLowerCase();
      if (word === "" || seen.has(key)) continue;
      seen.add(key);
      out.push(word);
    }
  }
  return out.slice(0, MAX_SCHOOL_WORDS);
}

/** The school's subjects (with their short names), Classes and tests' names, as the person can see them, each once. */
export async function readSchoolWords(supabase: SupabaseClient<Database>, schoolId: string): Promise<string[]> {
  const [subjects, classes, tests] = await Promise.all([
    supabase.from("subjects").select("name, short_name").eq("school_id", schoolId).is("archived_at", null).order("name"),
    supabase.from("class_levels").select("name").eq("school_id", schoolId).order("sort_order"),
    supabase.from("assessments").select("name").eq("school_id", schoolId).is("archived_at", null).order("created_at", { ascending: false }).limit(TESTS_READ),
  ]);
  for (const read of [subjects, classes, tests]) if (read.error) throw new Error(read.error.message);
  return words(
    (subjects.data ?? []).flatMap((s) => [s.name, s.short_name]),
    (classes.data ?? []).map((c) => c.name),
    (tests.data ?? []).map((t) => t.name),
  );
}

/**
 * Keeps each person's school words for ten minutes, so a teacher reading
 * forty marks does not wait on three reads before every piece. Kept per
 * person, since what one person can see is not what another can.
 */
export function createSchoolWordsCache(options: { now?: () => number; max?: number } = {}) {
  const now = options.now ?? Date.now;
  const max = options.max ?? MAX_KEPT;
  const kept = new Map<string, { at: number; words: string[] }>();
  return {
    async get(userId: string, schoolId: string, read: () => Promise<string[]>): Promise<string[]> {
      const key = `${userId}|${schoolId}`;
      const held = kept.get(key);
      if (held && now() - held.at < KEEP_MS) return held.words;
      const fresh = await read();
      kept.delete(key);
      kept.set(key, { at: now(), words: fresh });
      while (kept.size > max) kept.delete(kept.keys().next().value!);
      return fresh;
    },
  };
}
