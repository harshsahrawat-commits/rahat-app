/**
 * What the progress card page reads (read.ts). Which Sections it lists
 * (readKeptSections): the ones
 * the person keeps (progress_card_sections()), only where the Class keeps a
 * progress card (progress_card_classes()), this year's first and last year's
 * named by their year. The database decides both lists; this checks the page
 * keeps only the Sections both name (#1798, the builder's own check). Then
 * whether the Section keeps a card and its terms (readCardSetting), and the
 * term's children with their cards (readSectionCards), on a stand-in table
 * that keeps only the rows a query's filters keep (review of #2023).
 */
import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readCardSetting, readKeptSections, readSectionCards } from "./read";

const UKG = { name: "UKG", short_name: "UKG", sort_order: 3 };
const ONE = { name: "Class 1", short_name: "1", sort_order: 4 };
const THIS_YEAR = { name: "2026-27", ends_on: "2027-03-31" };
const LAST_YEAR = { name: "2025-26", ends_on: "2026-03-31" };

const section = (id: string, name: string, classId: string, cls: typeof UKG, year: typeof THIS_YEAR) => ({
  id,
  name,
  class_level_id: classId,
  class_levels: cls,
  academic_sessions: year,
});

describe("the Sections the progress card page lists", () => {
  it("Mrs Sharma, Class teacher of UKG-A and 1-A at a school that keeps cards up to UKG, and of UKG-A last year, sees UKG-A and last year's UKG-A, never 1-A", async () => {
    const supabase = createMockSupabase({
      user: { id: "mrs-sharma" },
      responses: {
        "rpc.progress_card_sections": { data: ["ukg-a", "one-a", "ukg-a-last"] },
        "rpc.progress_card_classes": { data: ["cl-ukg", "cl-ukg-last"] },
        "sections.select": {
          data: [
            section("one-a", "A", "cl-1", ONE, THIS_YEAR),
            section("ukg-a-last", "A", "cl-ukg-last", UKG, LAST_YEAR),
            section("ukg-a", "A", "cl-ukg", UKG, THIS_YEAR),
          ],
        },
      },
    });
    const kept = await readKeptSections({ supabase, schoolId: "sch" } as never, "2026-12-26");

    expect(kept).toEqual([
      { id: "ukg-a", label: "UKG-A", closedYear: null },
      { id: "ukg-a-last", label: "UKG-A", closedYear: "2025-26" },
    ]);
    expect(supabase.callsFor("rpc.progress_card_classes")[0]?.args).toEqual([{ s: "sch" }]);
  });

  it("the admin, who keeps all 60 of last year's Sections, has them read 50 at a time, so no address grows too long", async () => {
    const ids = Array.from({ length: 60 }, (_, i) => `sec-${i}`);
    const supabase = createMockSupabase({
      user: { id: "admin" },
      responses: {
        "rpc.progress_card_sections": { data: ids },
        "rpc.progress_card_classes": { data: ["cl-ukg"] },
        "sections.select": (chain) => {
          const asked = (chain.find((c) => c.method === "in")?.args[1] ?? []) as string[];
          return { data: asked.map((id) => section(id, id.slice(4), "cl-ukg", UKG, LAST_YEAR)) };
        },
      },
    });
    const kept = await readKeptSections({ supabase, schoolId: "sch" } as never, "2026-12-26");

    const reads = supabase.callsFor("sections").filter((c) => c.method === "in");
    expect(reads.map((c) => (c.args[1] as string[]).length)).toEqual([50, 10]);
    expect(kept).toHaveLength(60);
  });

  it("someone who keeps no Section reads nothing more", async () => {
    const supabase = createMockSupabase({ user: { id: "office" }, responses: { "rpc.progress_card_sections": { data: [] } } });
    expect(await readKeptSections({ supabase, schoolId: "sch" } as never, "2026-12-26")).toEqual([]);
    expect(supabase.callsFor("sections")).toEqual([]);
  });
});

/**
 * A table of the stand-in database that answers as Postgres would: only the
 * rows the chain's filters keep, in the order it asks for, one row for
 * maybeSingle. So a read that drops a filter or turns its order round gets
 * the wrong rows back, as it would from Rahat (review of #2023).
 */
type Row = Record<string, unknown>;
function table(rows: readonly Row[]) {
  return (chain: { method: string; args: unknown[] }[]) => {
    let out = [...rows];
    for (const { method, args } of chain) {
      const [col, value] = args as [string, unknown];
      if (method === "eq") out = out.filter((r) => r[col] === value);
      else if (method === "neq") out = out.filter((r) => r[col] !== value);
      else if (method === "in") out = out.filter((r) => (value as unknown[]).includes(r[col]));
      else if (method === "lte") out = out.filter((r) => String(r[col]) <= String(value));
      else if (method === "gte") out = out.filter((r) => String(r[col]) >= String(value));
      else if (method === "order") {
        const down = (args[1] as { ascending?: boolean } | undefined)?.ascending === false;
        out.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (down ? -1 : 1));
      }
    }
    return chain.some((c) => c.method === "maybeSingle") ? { data: out[0] ?? null } : { data: out };
  };
}

const TODAY = "2026-12-26";
const UKG_A = { id: "ukg-a", school_id: "sch", class_level_id: "cl-ukg", session_id: "ses-26" };
const TERMS = [
  { id: "t1", name: "Term 1", school_id: "sch", session_id: "ses-26", starts_on: "2026-04-01" },
  { id: "t2", name: "Term 2", school_id: "sch", session_id: "ses-26", starts_on: TODAY },
  { id: "t3", name: "Term 3", school_id: "sch", session_id: "ses-26", starts_on: "2027-01-06" },
  { id: "t-old", name: "Term 2", school_id: "sch", session_id: "ses-25", starts_on: "2025-10-01" },
];

describe("whether a Section keeps a progress card, and its terms (readCardSetting)", () => {
  const setting = (classes: string[]) =>
    readCardSetting(
      {
        supabase: createMockSupabase({
          user: { id: "mrs-das" },
          responses: { "sections.select": table([UKG_A]), "rpc.progress_card_classes": { data: classes }, "session_terms.select": table(TERMS) },
        }),
        schoolId: "sch",
      } as never,
      "ukg-a",
      TODAY,
    );

  it("UKG-A, in a Class that keeps a progress card, offers the first term and the one that begins today, not the one in eleven days nor last year's", async () => {
    expect(await setting(["cl-ukg"])).toEqual({
      covered: true,
      terms: [
        { id: "t1", name: "Term 1" },
        { id: "t2", name: "Term 2" },
      ],
    });
  });

  it("UKG-A at a school whose progress card stops at LKG keeps marks: no card there", async () => {
    expect((await setting(["cl-lkg"]))?.covered).toBe(false);
  });

  it("a Section of another school, or none at all, is no Section to show", async () => {
    const supabase = createMockSupabase({ user: { id: "mrs-das" }, responses: { "sections.select": table([{ ...UKG_A, school_id: "other" }]) } });
    expect(await readCardSetting({ supabase, schoolId: "sch" } as never, "ukg-a", TODAY)).toBeNull();
  });
});

describe("the term's children and their cards (readSectionCards)", () => {
  const place = (student_id: string, name: string, roll_no: string, valid_from: string, valid_to: string | null, section_id = "ukg-a", status = "active") => ({
    school_id: "sch",
    section_id,
    student_id,
    roll_no,
    valid_from,
    valid_to,
    status,
    students: { full_name: name },
  });
  const card = (student_id: string, term_id: string, at: { written_at: string; changed_at?: string | null; shared_at?: string | null }, level = "beginner") => ({
    school_id: "sch",
    student_id,
    term_id,
    areas: { language: { level } },
    writer_name: "Meena Das",
    shared_at: at.shared_at ?? null,
    written_at: at.written_at,
    changed_at: at.changed_at ?? null,
  });
  const read = (responses: Record<string, unknown>) =>
    readSectionCards(
      { supabase: createMockSupabase({ user: { id: "mrs-das" }, responses: { "rpc.progress_card_children": { data: ["aarav", "riya"] }, ...responses } as never }), schoolId: "sch" } as never,
      "ukg-a",
      "t2",
      TODAY,
    );

  it("Aarav's card was saved on 3 November and changed on 20 December: the page sends back 20 December with the next save, so it is not refused as saved by someone else", async () => {
    const rows = await read({
      "enrollments.select": table([place("aarav", "Aarav Kumar", "1", "2026-04-01", null)]),
      "progress_cards.select": table([card("aarav", "t2", { written_at: "2026-11-03T05:00:00.123456+00:00", changed_at: "2026-12-20T06:30:00.654321+00:00" })]),
    });
    expect(rows.find((r) => r.studentId === "aarav")?.card?.savedAt).toBe("2026-12-20T06:30:00.654321+00:00");
  });

  it("a card saved once and never changed sends back the moment it was written", async () => {
    const rows = await read({
      "enrollments.select": table([place("aarav", "Aarav Kumar", "1", "2026-04-01", null)]),
      "progress_cards.select": table([card("aarav", "t2", { written_at: "2026-11-03T05:00:00.123456+00:00" })]),
    });
    expect(rows.find((r) => r.studentId === "aarav")?.card?.savedAt).toBe("2026-11-03T05:00:00.123456+00:00");
  });

  it("this term's page shows this term's card: Aarav's first-term card, Proficient in Language, stays off it", async () => {
    const rows = await read({
      "enrollments.select": table([place("aarav", "Aarav Kumar", "1", "2026-04-01", null)]),
      "progress_cards.select": table([card("aarav", "t1", { written_at: "2026-09-30T05:00:00+00:00", shared_at: "2026-09-30T06:00:00+00:00" }, "proficient")]),
    });
    expect(rows.find((r) => r.studentId === "aarav")?.card).toBeNull();
  });

  it("Riya left UKG-A for UKG-B in August and came back in November: her roll number is her latest one, 14, and she is in UKG-A today", async () => {
    const rows = await read({
      "enrollments.select": table([
        place("riya", "Riya Sharma", "9", "2026-04-01", "2026-08-15"),
        place("riya", "Riya Sharma", "3", "2026-08-16", "2026-11-01", "ukg-b"),
        place("riya", "Riya Sharma", "14", "2026-11-02", null),
        place("aarav", "Aarav Kumar", "1", "2026-04-01", null),
      ]),
      "progress_cards.select": table([]),
    });
    expect(rows.map((r) => [r.studentId, r.rollNo, r.placedToday])).toEqual([
      ["aarav", "1", true],
      ["riya", "14", true],
    ]);
  });

  it("Kabir, whose place in UKG-A ended yesterday, keeps his row for this term's card but reads as no longer in UKG-A", async () => {
    const rows = await read({
      "rpc.progress_card_children": { data: ["kabir"] },
      "enrollments.select": table([place("kabir", "Kabir Rao", "7", "2026-04-01", "2026-12-25")]),
      "progress_cards.select": table([]),
    });
    expect(rows.map((r) => [r.name, r.placedToday])).toEqual([["Kabir Rao", false]]);
  });

  it("when Rahat cannot read the cards, the page fails instead of showing every child as not started", async () => {
    await expect(
      read({
        "enrollments.select": table([place("aarav", "Aarav Kumar", "1", "2026-04-01", null)]),
        "progress_cards.select": { data: null, error: { message: "connection reset", code: "08006" } },
      }),
    ).rejects.toThrow();
  });
});
