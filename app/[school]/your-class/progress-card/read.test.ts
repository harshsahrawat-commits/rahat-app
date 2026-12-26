/**
 * Which Sections the progress card page lists (readKeptSections): the ones
 * the person keeps (progress_card_sections()), only where the Class keeps a
 * progress card (progress_card_classes()), this year's first and last year's
 * named by their year. The database decides both lists; this checks the page
 * keeps only the Sections both name (#1798, the builder's own check).
 */
import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readKeptSections } from "./read";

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
