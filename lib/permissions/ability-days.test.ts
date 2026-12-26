import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

import { abilityLastDay } from "./ability-days";
import { withLastDays } from "./ability-read";

// 2026-27 and 2027-28, as Anita (admin) dated them.
const LAST = { startsOn: "2026-04-01", endsOn: "2027-03-31" };
const TODAY = "2027-04-05";
const NOW = { startsOn: "2027-04-01", endsOn: "2028-03-31" };

describe("the last day of an ability given for one Section (#1741)", () => {
  it("is 2026-27's last day once 2027-28 is the school's session, and its own while 2026-27 is", () => {
    expect(abilityLastDay({ code: "health.see", given: true, to: null }, LAST, NOW.startsOn)).toBe("2027-03-31");
    expect(abilityLastDay({ code: "health.see", given: true, to: "2027-06-30" }, LAST, NOW.startsOn)).toBe("2027-03-31");
    expect(abilityLastDay({ code: "health.see", given: true, to: null }, LAST, LAST.startsOn)).toBeNull();
    expect(abilityLastDay({ code: "health.see", given: true, to: "2027-06-30" }, LAST, LAST.startsOn)).toBe("2027-06-30");
  });

  it("is said from the start: with 2027-28 started on 25 March, one given until 30 June or with no last day stops on 31 March", () => {
    expect(abilityLastDay({ code: "health.see", given: true, to: "2027-06-30" }, LAST, "2027-03-25")).toBe("2027-03-31");
    expect(abilityLastDay({ code: "health.see", given: true, to: null }, LAST, "2027-03-25")).toBe("2027-03-31");
  });

  it("is not the year's for \"admit children\": a leaving of 31 March is typed in April, so it holds until Anita ends it", () => {
    expect(abilityLastDay({ code: "pupils.admit", given: true, to: null }, LAST, NOW.startsOn)).toBeNull();
  });

  it("stays the day Anita gave it when that came first, and nothing changes for this year's Section or one taken away", () => {
    expect(abilityLastDay({ code: "health.see", given: true, to: "2026-10-31" }, LAST, NOW.startsOn)).toBe("2026-10-31");
    expect(abilityLastDay({ code: "health.see", given: true, to: null }, NOW, NOW.startsOn)).toBeNull();
    expect(abilityLastDay({ code: "health.see", given: false, to: null }, LAST, NOW.startsOn)).toBeNull();
    expect(abilityLastDay({ code: "health.see", given: true, to: null }, null, NOW.startsOn)).toBeNull();
  });
});

describe("abilities as the person's page and Rahat read them (#1741)", () => {
  const db = (sections: { data?: unknown; error?: unknown }) =>
    createMockSupabase({
      user: null,
      responses: {
        "sections.select": sections,
        "academic_sessions.select": { data: [{ id: "y26", name: "2026-27", starts_on: LAST.startsOn, ends_on: LAST.endsOn }, { id: "y27", name: "2027-28", starts_on: NOW.startsOn, ends_on: NOW.endsOn }] },
        "schools.select": { data: { current_session_id: "y27" } },
      } as never,
    });
  const row = (section_id: string | null) => ({ id: `for ${section_id}`, code: "health.see", given: true, valid_from: "2026-06-01", section_id, valid_to: null as string | null });

  it("give 3-A of 2026-27 the year's last day, and leave 3-A of 2027-28 and the whole school open", async () => {
    const read = db({ data: [{ id: "old3A", session_id: "y26" }, { id: "new3A", session_id: "y27" }] });
    const held = await withLastDays(read as never, "school-1", TODAY, [row("old3A"), row("new3A"), row(null)]);
    expect(held.map((r) => r.valid_to)).toEqual(["2027-03-31", null, null]);
    // Last year's 3-A says its year, or it would read as this year's.
    expect(held.map((r) => r.year)).toEqual(["2026-27", null, null]);
  });

  it("name the year of one taken away for 3-A of 2026-27, which stays in the current list", async () => {
    const [taken] = await withLastDays(db({ data: [{ id: "old3A", session_id: "y26" }] }) as never, "school-1", TODAY, [{ ...row("old3A"), given: false }]);
    expect(taken).toMatchObject({ valid_to: null, year: "2026-27" });
  });

  it("say one that begins on 5 April, for 3-A of 2026-27, ended with that year once 2027-28 is started, even on 28 March", async () => {
    const read = () => db({ data: [{ id: "old3A", session_id: "y26" }] }) as never;
    const [never] = await withLastDays(read(), "school-1", "2027-03-28", [{ ...row("old3A"), valid_from: "2027-04-05" }]);
    expect(never).toMatchObject({ endedWithYear: true, canEnd: false });
    const [last] = await withLastDays(read(), "school-1", "2027-03-28", [{ ...row("old3A"), valid_from: "2027-03-31" }]);
    expect(last).toMatchObject({ endedWithYear: false, canEnd: true, valid_to: "2027-03-31" });
  });

  it("let Anita end one sooner while it still holds and she gave it no last day, and not after", async () => {
    const read = () => db({ data: [{ id: "old3A", session_id: "y26" }] }) as never;
    const canEnd = async (day: string, to: string | null) => (await withLastDays(read(), "school-1", day, [{ ...row("old3A"), valid_to: to }]))[0]!.canEnd;
    expect(await canEnd("2027-03-31", null)).toBe(true);
    expect(await canEnd("2027-04-01", null)).toBe(false);
    expect(await canEnd("2027-03-28", "2027-06-30")).toBe(false);
  });

  it("say the read failed, never that a last year's ability is still held", async () => {
    await expect(withLastDays(db({ error: { message: "boom" } }) as never, "school-1", TODAY, [row("old3A")])).rejects.toThrow();
  });
});
