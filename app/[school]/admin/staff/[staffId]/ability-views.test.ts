import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { DEFAULT_TERMS } from "@/lib/terms";
import { staffCopy } from "../copy";
import { readAbilityViews, type AbilityRow } from "./ability-views";

/** Mr Amit Kumar's page as Anita (admin) reads it after she started 2027-28; "See health" was given for 3-A of 2026-27. */
const read = (today: string, over: Partial<AbilityRow> = {}) =>
  readAbilityViews(
    createMockSupabase({
      responses: {
        "sections.select": { data: [{ id: "old3A", session_id: "y26", name: "A", class_level_id: "c3" }] },
        "academic_sessions.select": {
          data: [
            { id: "y26", name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" },
            { id: "y27", name: "2027-28", starts_on: "2027-04-01", ends_on: "2028-03-31" },
          ],
        },
        "schools.select": { data: { current_session_id: "y27" } },
        "class_levels.select": { data: [{ id: "c3", name: "Class III", short_name: "3" }] },
      },
    }) as never,
    "school-1",
    today,
    [{ id: "a1", code: "health.see", given: true, scope: "section", class_level_ids: null, section_id: "old3A", valid_from: "2026-06-01", valid_to: null, ...over }],
    { copy: staffCopy(DEFAULT_TERMS), sentence: (code) => code, classNames: new Map(), sectionNames: new Map([["new3A", "3-A"]]), outweighed: () => undefined },
  );

describe("a person's abilities on their page in School set-up, once 2027-28 is started (#1741)", () => {
  it("shows Mr Amit Kumar's 'See health' for 3-A of 2026-27 until 31 March 2027, never as still held", async () => {
    expect(await read("2027-04-05")).toEqual([
      { id: "a1", what: "health.see", given: true, where: "in 3-A of 2026-27", from: "2026-06-01", to: "2027-03-31", note: undefined, ended: null },
    ]);
  });

  it("with 2027-28 started early, says 31 March for one given until 30 June, and 'ended with 2026-27' for one to begin on 5 April", async () => {
    expect((await read("2027-03-28", { valid_to: "2027-06-30" }))[0]).toMatchObject({ to: "2027-03-31", ended: null });
    expect((await read("2027-03-28", { valid_from: "2027-04-05" }))[0]).toMatchObject({ ended: "ended with 2026-27" });
  });
});

describe("the day 'Ends on' starts from, on a person's page in School set-up (#1977)", () => {
  const dated = { valid_from: "2026-06-01", valid_to: "2027-01-15" };

  it("is today for a permission that has begun and has a last day ahead, and the date box takes that day", async () => {
    expect((await read("2026-12-27", dated))[0]).toMatchObject({ endFrom: "2026-12-27" });
    expect(readFileSync(join(__dirname, "PersonManager.tsx"), "utf8")).toContain("min={a.endFrom ?? a.from}");
  });

  it("is left at its first day for one with no last day, and for one that has not begun", async () => {
    expect((await read("2026-12-27"))[0]).not.toHaveProperty("endFrom");
    expect((await read("2026-12-27", { valid_from: "2027-01-10", valid_to: "2027-03-31" }))[0]).not.toHaveProperty("endFrom");
  });
});
