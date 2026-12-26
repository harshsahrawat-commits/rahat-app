/**
 * The school's own words, told to Sarvam after the names on the page, so a
 * subject, a Class or a test the school names its own way ("EVS", "UKG",
 * "UT-2", "Sanskrit") comes back spelt as the school spells it (#1550's
 * idea 1, taken into the voice lane by the coordinator on 22 December 2026:
 * "the school's own words given to Sarvam, no personal details added").
 *
 * Only three tables are read, the school's subjects, its Classes and its
 * tests, and only their names: never a table about a child, a family or a
 * member of staff. A teacher types a test's name freely ("Retest - Riya"), so
 * of a test only its codes are told (testCodes). They are read as the person
 * speaking, so row-level security gives back only what that person can
 * already see. A failed read is the caller's to log; the person is still
 * heard (lib/speech/hear.ts).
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

/** Roman figures as schools write a test's number ("SA-II"), longest first so "XII" is not read as "X". */
const ROMAN = "(?:XII|XI|IX|X|VIII|VII|VI|IV|V|III|II|I)";
/** One word that is a code: one to three capitals and a figure, such as "UT-2", "FA1", "SA-II" or "UT-2A". */
const CODE = new RegExp(`^\\p{Lu}{1,3}(?:-?\\p{N}{1,2}\\p{Lu}?|-${ROMAN})$`, "u");
/** A code written with a space, "UT 2" or "SA II": its letters, then its figure as the next word. */
const LETTERS = /^\p{Lu}{1,3}$/u;
const FIGURE = new RegExp(`^(?:\\p{N}{1,2}|${ROMAN})$`, "u");

/**
 * The codes in a test's name, such as "UT-2", "FA1", "SA-II" or "UT 2". Nothing else a teacher typed is told, so a
 * test named after a child ("Retest - Riya", "Riya's UT-2") never puts the child's name in front of Sarvam (the
 * routine review of #1864, 26 December 2026), and a name made of whole words ("Half-Yearly", "Unit Test 2") is not
 * told at all: Sarvam writes everyday words without help. A name typed in capitals with a figure beside it ("RAM2")
 * is the one case it would let through.
 */
export function testCodes(name: string): string[] {
  const words = name
    .replace(/[\u2010-\u2015]/g, "-")
    .split(/[\s()[\]{}/\\,;:+&|]+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((w) => w !== "");
  const codes: string[] = [];
  for (let k = 0; k < words.length; k++) {
    if (CODE.test(words[k])) codes.push(words[k]);
    else if (LETTERS.test(words[k]) && k + 1 < words.length && FIGURE.test(words[k + 1])) codes.push(`${words[k]} ${words[++k]}`);
  }
  return codes;
}

/**
 * The lists' words taken in turn, one from each, each word once whatever its case, so the school's subjects,
 * Classes and tests all reach Sarvam even when the names on the page leave only a few places (the routine review
 * of #1864: placed first, a school's subjects alone filled all 49).
 */
function inTurn(...lists: (string | null | undefined)[][]): string[] {
  const queues = lists.map((list) => list.map((raw) => (raw ?? "").trim().replace(/\s+/g, " ")).filter((w) => w !== ""));
  const next = queues.map(() => 0);
  const seen = new Set<string>();
  const out: string[] = [];
  while (out.length < MAX_SCHOOL_WORDS && queues.some((q, i) => next[i] < q.length)) {
    queues.forEach((queue, i) => {
      while (next[i] < queue.length) {
        const word = queue[next[i]++];
        if (seen.has(word.toLowerCase())) continue;
        seen.add(word.toLowerCase());
        out.push(word);
        break;
      }
    });
  }
  return out.slice(0, MAX_SCHOOL_WORDS);
}

/**
 * The school's subjects (each with its short name), Classes and the codes of its tests, as the person can see them,
 * taken in turn, each word once.
 */
export async function readSchoolWords(supabase: SupabaseClient<Database>, schoolId: string): Promise<string[]> {
  const [subjects, classes, tests] = await Promise.all([
    supabase.from("subjects").select("name, short_name").eq("school_id", schoolId).is("archived_at", null).order("name"),
    supabase.from("class_levels").select("name").eq("school_id", schoolId).order("sort_order"),
    supabase.from("assessments").select("name").eq("school_id", schoolId).is("archived_at", null).order("created_at", { ascending: false }).limit(TESTS_READ),
  ]);
  for (const read of [subjects, classes, tests]) if (read.error) throw new Error(read.error.message);
  return inTurn(
    (subjects.data ?? []).flatMap((s) => [s.name, s.short_name]),
    (classes.data ?? []).map((c) => c.name),
    (tests.data ?? []).flatMap((t) => testCodes(t.name)),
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
