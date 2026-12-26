import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { sarvamKeyterms } from "./sarvam";
import { createSchoolWordsCache, readSchoolWords, testCodes, MAX_SCHOOL_WORDS } from "./school-words";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const has = (chain: CallRecord[], method: string, ...args: unknown[]) => chain.some((c) => c.method === method && JSON.stringify(c.args.slice(0, args.length)) === JSON.stringify(args));

const SCHOOL_DATA: MockResponses = {
  "subjects.select": (chain) =>
    has(chain, "eq", "school_id", SCHOOL) && has(chain, "is", "archived_at", null)
      ? { data: [{ name: "Environmental Studies", short_name: "EVS" }, { name: "Sanskrit", short_name: null }, { name: "Mathematics", short_name: "Maths" }], error: null }
      : { data: [], error: null },
  "class_levels.select": (chain) => (has(chain, "eq", "school_id", SCHOOL) ? { data: [{ name: "UKG" }, { name: "Class 8" }], error: null } : { data: [], error: null }),
  "assessments.select": (chain) =>
    has(chain, "eq", "school_id", SCHOOL) && has(chain, "is", "archived_at", null)
      ? { data: [{ name: "UT-2" }, { name: "Half-Yearly" }, { name: "Retest UT-2" }, { name: "Sanskrit" }], error: null }
      : { data: [], error: null },
};

describe("the school's own words Sarvam is told (#1550's idea 1)", () => {
  // The order taken in turn and the tests' codes alone are the routine review of #1864's two findings (26 December 2026).
  it("reads the school's subjects with their short names, its Classes and its tests' codes, taking them in turn, each word once", async () => {
    const supabase = createMockSupabase({ user: { id: "teacher-1" }, responses: SCHOOL_DATA });
    expect(await readSchoolWords(supabase as never, SCHOOL)).toEqual(["Environmental Studies", "UKG", "UT-2", "EVS", "Class 8", "Sanskrit", "Mathematics", "Maths"]);
  });

  it("reads only the school's subjects, Classes and tests, never a table that holds a child, a family or a member of staff", async () => {
    const supabase = createMockSupabase({ user: { id: "teacher-1" }, responses: SCHOOL_DATA });
    await readSchoolWords(supabase as never, SCHOOL);
    const tables = new Set(supabase.calls.map((c) => c.table));
    expect([...tables].sort()).toEqual(["assessments", "class_levels", "subjects"]);
    for (const table of tables) expect(supabase.callsFor(table).filter((c) => c.method === "select").map((c) => c.args[0])).not.toContainEqual(expect.stringMatching(/student|guardian|staff|teacher|full_name|email|phone/));
  });

  it("leaves out a subject or a test the school has archived", async () => {
    const supabase = createMockSupabase({ user: { id: "teacher-1" }, responses: SCHOOL_DATA });
    await readSchoolWords(supabase as never, SCHOOL);
    expect(has(supabase.callsFor("subjects"), "is", "archived_at", null)).toBe(true);
    expect(has(supabase.callsFor("assessments"), "is", "archived_at", null)).toBe(true);
  });

  it("keeps no more words than Sarvam could be told", async () => {
    const many = Array.from({ length: 80 }, (_, k) => ({ name: `PT-${k}` }));
    const supabase = createMockSupabase({ user: { id: "teacher-1" }, responses: { ...SCHOOL_DATA, "assessments.select": { data: many, error: null } } });
    const words = await readSchoolWords(supabase as never, SCHOOL);
    expect(words).toHaveLength(MAX_SCHOOL_WORDS);
    expect(words.slice(0, 3)).toEqual(["Environmental Studies", "UKG", "PT-0"]);
  });

  // Routine review of #1864 (26 December 2026): placed first, 25 subjects with short names filled all 49 places, so a
  // school's "UKG" and "UT-2" were never told, and on a class page with 40 children only subjects were.
  it("gives the school's Classes and tests their turn even when its subjects alone would fill every place", async () => {
    const subjects = Array.from({ length: 30 }, (_, k) => ({ name: `Subject Number ${k}`, short_name: `SN${k}` }));
    const classes = ["Nursery", "LKG", "UKG", ...Array.from({ length: 12 }, (_, k) => `Class ${k + 1}`)].map((name) => ({ name }));
    const tests = Array.from({ length: 20 }, (_, k) => ({ name: `UT-${k + 1}` }));
    const supabase = createMockSupabase({ user: { id: "teacher-1" }, responses: { "subjects.select": { data: subjects, error: null }, "class_levels.select": { data: classes, error: null }, "assessments.select": { data: tests, error: null } } });
    const words = await readSchoolWords(supabase as never, SCHOOL);
    expect(words).toHaveLength(MAX_SCHOOL_WORDS);
    expect(words).toContain("UKG");
    expect(words).toContain("UT-2");
    // A class page with 40 children leaves Sarvam nine places: a subject, a Class and a test each get theirs.
    const children = Array.from({ length: 40 }, (_, k) => `Child Number${k}`);
    const told = sarvamKeyterms(children, words).slice(41);
    expect(told).toEqual(["Subject Number 0", "Nursery", "UT-1", "SN0", "LKG", "UT-2", "Subject Number 1", "UKG", "UT-3"]);
  });

  // Routine review of #1864 (26 December 2026): a teacher types a test's name freely, so "Retest - Riya" would have
  // put Riya's name in front of Sarvam from any page. Only a test's codes are told.
  it("tells Sarvam only the codes in a test's name, such as UT-2 or FA1, so a test named after a child never sends the child's name", async () => {
    expect(testCodes("Retest - Riya")).toEqual([]);
    expect(testCodes("Riya's UT-2")).toEqual(["UT-2"]);
    expect(testCodes("FA1 (Maths), SA-2")).toEqual(["FA1", "SA-2"]);
    expect(testCodes("Half-Yearly")).toEqual([]);
    expect(testCodes("RIYA")).toEqual([]);
    expect(testCodes("Term-2 for Aarav2")).toEqual([]);
    // The self-check of the fix (26 December 2026): codes as schools write them, with Roman figures, a space, brackets or a slash.
    expect(testCodes("SA-II")).toEqual(["SA-II"]);
    expect(testCodes("FA-I and PT-III")).toEqual(["FA-I", "PT-III"]);
    expect(testCodes("UT 2")).toEqual(["UT 2"]);
    expect(testCodes("UT-2(Maths)")).toEqual(["UT-2"]);
    expect(testCodes("FA1/FA2")).toEqual(["FA1", "FA2"]);
    expect(testCodes("SA–II")).toEqual(["SA-II"]);
    expect(testCodes("Unit Test 2")).toEqual([]);
    const supabase = createMockSupabase({ user: { id: "teacher-1" }, responses: { ...SCHOOL_DATA, "assessments.select": { data: [{ name: "Retest - Riya" }, { name: "Riya's UT-2" }, { name: "Half-Yearly" }], error: null } } });
    const words = await readSchoolWords(supabase as never, SCHOOL);
    expect(words).toContain("UT-2");
    expect(words.join(" ")).not.toMatch(/riya|retest|yearly/i);
  });

  it("fails when the school cannot be read, so the speech step logs it and goes on without the words", async () => {
    const supabase = createMockSupabase({ user: { id: "teacher-1" }, responses: { ...SCHOOL_DATA, "subjects.select": { data: null, error: { message: "permission denied for table subjects" } } } });
    await expect(readSchoolWords(supabase as never, SCHOOL)).rejects.toThrow("permission denied for table subjects");
  });
});

describe("remembering a school's words for ten minutes", () => {
  it("reads a person's school once in ten minutes, again after, and separately for another person or school", async () => {
    let now = Date.parse("2026-12-22T10:00:00Z");
    const reads: string[] = [];
    const cache = createSchoolWordsCache({ now: () => now });
    const read = (who: string) => async () => (reads.push(who), [who]);

    expect(await cache.get("teacher-1", SCHOOL, read("teacher-1"))).toEqual(["teacher-1"]);
    now += 9 * 60_000;
    expect(await cache.get("teacher-1", SCHOOL, read("teacher-1 again"))).toEqual(["teacher-1"]);
    expect(await cache.get("teacher-2", SCHOOL, read("teacher-2"))).toEqual(["teacher-2"]);
    expect(await cache.get("teacher-1", "another-school", read("teacher-1 elsewhere"))).toEqual(["teacher-1 elsewhere"]);
    now += 2 * 60_000;
    expect(await cache.get("teacher-1", SCHOOL, read("teacher-1 later"))).toEqual(["teacher-1 later"]);
    expect(reads).toEqual(["teacher-1", "teacher-2", "teacher-1 elsewhere", "teacher-1 later"]);
  });

  it("does not remember a failed read, so the next piece tries again", async () => {
    const cache = createSchoolWordsCache({ now: () => 0 });
    await expect(cache.get("teacher-1", SCHOOL, async () => Promise.reject(new Error("timeout")))).rejects.toThrow("timeout");
    expect(await cache.get("teacher-1", SCHOOL, async () => ["Sanskrit"])).toEqual(["Sanskrit"]);
  });

  it("forgets the oldest person's words once it holds as many as it may", async () => {
    const cache = createSchoolWordsCache({ now: () => 0, max: 2 });
    const reads: string[] = [];
    const read = (who: string) => async () => (reads.push(who), [who]);
    await cache.get("a", SCHOOL, read("a"));
    await cache.get("b", SCHOOL, read("b"));
    await cache.get("c", SCHOOL, read("c"));
    await cache.get("a", SCHOOL, read("a"));
    expect(reads).toEqual(["a", "b", "c", "a"]);
  });
});
