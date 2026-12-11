import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { openTodayWhy, registersITakeToday, type OpenToday } from "./takers";

const TODAY = "2026-12-10";
const A = "3-A";

describe("why a register is open to someone today only (audit F-046, F-266)", () => {
  it("names the way in the person most likely knows of: a naming, then their own cover request, then the first lesson", () => {
    const rows: OpenToday[] = [
      { sectionId: A, day: TODAY, why: "first_lesson" },
      { sectionId: A, day: TODAY, why: "asked" },
      { sectionId: A, day: TODAY, why: "named" },
    ];
    expect(openTodayWhy(rows, A, TODAY)).toBe("named");
    expect(openTodayWhy(rows.slice(0, 2), A, TODAY)).toBe("asked");
    expect(openTodayWhy(rows.slice(0, 1), A, TODAY)).toBe("first_lesson");
  });

  it("is null for another Section, another day, or no row at all", () => {
    const rows: OpenToday[] = [{ sectionId: A, day: TODAY, why: "named" }];
    expect(openTodayWhy(rows, "3-B", TODAY)).toBeNull();
    expect(openTodayWhy(rows, A, "2026-12-11")).toBeNull();
    expect(openTodayWhy([], A, TODAY)).toBeNull();
  });
});

describe("the registers someone takes today (audit F-046)", () => {
  it("joins those they keep to those open to them today only, never another day's", async () => {
    const supabase = createMockSupabase({
      user: { id: "u" },
      responses: {
        "rpc.registers_i_keep": { data: [A] },
        "rpc.registers_i_cover": { data: [{ section_id: "3-B", day: TODAY, why: "named" }, { section_id: "3-C", day: "2026-12-11", why: "named" }] },
      },
    });
    expect([...(await registersITakeToday(supabase as never, TODAY))].sort()).toEqual([A, "3-B"]);
  });

  it("throws when the database can't say, rather than answer none", async () => {
    const supabase = createMockSupabase({ user: { id: "u" }, responses: { "rpc.registers_i_keep": { error: { message: "down" } } } });
    await expect(registersITakeToday(supabase as never, TODAY)).rejects.toBeTruthy();
  });
});
