import { describe, expect, it, vi } from "vitest";
import { SETTINGS } from "@/lib/adapting/plan";
import type { RulebookRow } from "@/lib/rulebook/view";
import { RULEBOOK_WORDS } from "@/lib/rulebook/words";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import type { ServerSupabase, StaffToolContext } from "./context";
import { REAL_SCHOOL_RULES_READS, SCHOOL_RULES_TOOL, SCHOOL_RULES_TOOL_WORDS as W, schoolRulesTools, type SchoolRulesReads } from "./school-rules";

/**
 * The school's rules in the Rahat bar (audit F-045, Harsh's answer a of 8
 * December 2026). Which lines a person reads is the database's answer
 * (school_rulebook_read, proven in the RLS suite); here, that the bar says
 * what School rules shows from the same read, and never a line taken out.
 */

const ctx = (admin = false): StaffToolContext => ({
  db: {} as ServerSupabase,
  userId: "user-dev",
  schoolId: "school-dev",
  slug: "dev-school",
  today: "2026-12-12",
  sections: async () => [],
  who: { admin, codes: [] },
});

const line = (id: string, place: string, words: string, more: Partial<RulebookRow> = {}): RulebookRow => ({
  id,
  place,
  words,
  applied_words: words,
  for_kind: null,
  for_code: null,
  changed_at: null,
  removed_at: null,
  ...more,
});

const leaveAhead = line("r1", "leave", "Apply for leave two days ahead");
const lateBus = line("r2", "procedure", "When a bus is late, the transport in-charge calls the Class teacher first.");
const passMark = line("r3", "setting.pass_mark_percent", "The pass mark is 40%");
const oldRule = line("r4", "procedure", "Late slips go to the Class teacher", { removed_at: "2026-12-09T05:00:00Z" });

const reads = (rows: RulebookRow[]): SchoolRulesReads => ({ rows: vi.fn(async () => rows) });
const run = (rows: RulebookRow[], admin = false) => schoolRulesTools(ctx(admin), reads(rows))[0]!.run({} as never, undefined);

describe("school_rules in the Rahat bar", () => {
  it("is one read, named school_rules, that every member of staff is offered", () => {
    const [tool] = schoolRulesTools(ctx(), reads([]));
    expect(tool!.name).toBe(SCHOOL_RULES_TOOL);
    expect(tool!.does).toBe("read");
  });

  it("tells Mr Dev (teacher; Maths, Class 6) the rules his read returned, under School rules' own headings and order, with a button to School rules", async () => {
    const out = await run([lateBus, leaveAhead, passMark]);
    expect(out.output).toEqual({
      rules: [
        { heading: "Staff leave", lines: ["Apply for leave two days ahead"] },
        { heading: SETTINGS, lines: ["The pass mark is 40%"] },
        { heading: RULEBOOK_WORDS.procedures, lines: ["When a bus is late, the transport in-charge calls the Class teacher first."] },
      ],
      note: W.note,
      notListed: W.notListed,
    });
    expect(out.line).toBe("3 rules under 3 headings");
    expect(out.links).toEqual([{ href: "/dev-school/rules", title: "Open School rules" }]);
  });

  it("never tells anyone a rule taken out, even the admin, whose read returns it, and tells the admin School rules shows it", async () => {
    const staff = await run([leaveAhead, oldRule]);
    expect(JSON.stringify(staff.output)).not.toContain("Late slips");
    const admin = await run([leaveAhead, oldRule], true);
    expect(JSON.stringify(admin.output)).not.toContain("Late slips");
    expect(admin.output).toMatchObject({ takenOut: W.takenOut });
  });

  it("says the school has no rules written down yet when the read returns none", async () => {
    const out = await run([]);
    expect(out.output).toEqual({ none: RULEBOOK_WORDS.none });
    expect(out.line).toBe("No rules written down");
  });

  it("reads the lines through the person's own session, from this school, as School rules reads them", async () => {
    const db = createMockSupabase({ responses: { "school_rulebook.select": { data: [leaveAhead], error: null } } });
    const rows = await REAL_SCHOOL_RULES_READS.rows({ ...ctx(), db: db as unknown as ServerSupabase });
    expect(rows).toEqual([leaveAhead]);
    expect(db.callsFor("school_rulebook")).toContainEqual({ table: "school_rulebook", method: "eq", args: ["school_id", "school-dev"] });
  });
});
