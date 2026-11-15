import { describe, expect, it, vi } from "vitest";
import { changeSpec } from "./changes";
import { NEXTGEN_BANK } from "./nextgen-bank";
import { SPOKEN_BANK } from "./spoken-bank";
import { TASK_BANK } from "./task-bank";
import { wordingSet } from "./wording-bank";
import { staffTools } from "./tools";
import type { ServerSupabase } from "./tools/context";
import { parentTools } from "./tools/parents";

vi.mock("@/app/actions/memory", () => ({ saveMemoryEntry: vi.fn(), forgetMemoryEntry: vi.fn() }));
vi.mock("@/app/actions/attendance", () => ({ markAttendance: vi.fn(), takeBackAttendanceMark: vi.fn() }));

/** The race's task bank, NextGen's (nextgen-bank.ts), the wording set (wording-bank.ts) and the spoken request bank (spoken-bank.ts) stay true to the tools and changes Rahat has. */
describe.each([
  ["the task bank", TASK_BANK],
  ["NextGen's bank", NEXTGEN_BANK],
  ["the wording set", wordingSet("2026-11-06")],
  ["the spoken request bank", SPOKEN_BANK],
])("%s", (_name, bank) => {
  const staff = new Set(staffTools({ db: {} as ServerSupabase, schoolId: "s", slug: "s", today: "2026-11-04", sections: async () => [], who: { admin: false, codes: [] }, userId: "user-sharma" }).map((t) => t.name));
  const parent = new Set(parentTools({ db: {} as ServerSupabase, schoolId: "s", today: "2026-11-04", children: async () => [] }).map((t) => t.name));

  it("names each task once, with words to ask", () => {
    const ids = bank.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of bank) {
      expect(t.id, t.id).toMatch(/^[a-z]+-\d+$/);
      expect(t.words.trim().length, t.id).toBeGreaterThan(5);
    }
  });

  it("expects only tools Rahat offers and cards it can carry out", () => {
    for (const t of bank) {
      // A parent's question is offered the parent's reads, everyone else's the staff tools.
      const tools = t.who === "parent" ? parent : staff;
      for (const read of t.reads) expect(tools.has(read), `${t.id}: ${read}`).toBe(true);
      // A card is a change Rahat carries out; one tool may propose several (School set-up's change_section adds, changes or removes a Section).
      if (t.card) expect(changeSpec(t.card.tool), `${t.id}: ${t.card.tool}`).not.toBeNull();
    }
  });
});
