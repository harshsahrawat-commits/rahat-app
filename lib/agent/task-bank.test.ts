import { describe, expect, it, vi } from "vitest";
import { changeSpec } from "./changes";
import { TASK_BANK } from "./task-bank";
import { staffTools } from "./tools";
import type { ServerSupabase } from "./tools/context";

vi.mock("@/app/actions/memory", () => ({ saveMemoryEntry: vi.fn(), forgetMemoryEntry: vi.fn() }));
vi.mock("@/app/actions/attendance", () => ({ markAttendance: vi.fn(), takeBackAttendanceMark: vi.fn() }));

/** The race's task bank stays true to the tools and changes Rahat has. */
describe("the task bank", () => {
  const tools = new Set(staffTools({ db: {} as ServerSupabase, schoolId: "s", today: "2026-11-04", sections: async () => [], who: { admin: false, codes: [] } }).map((t) => t.name));

  it("names each task once, with words to ask", () => {
    const ids = TASK_BANK.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TASK_BANK) {
      expect(t.id, t.id).toMatch(/^[a-z]+-\d+$/);
      expect(t.words.trim().length, t.id).toBeGreaterThan(5);
    }
  });

  it("expects only tools Rahat offers and cards it can carry out", () => {
    for (const t of TASK_BANK) {
      for (const read of t.reads) expect(tools.has(read), `${t.id}: ${read}`).toBe(true);
      if (t.card) {
        expect(tools.has(t.card.tool), `${t.id}: ${t.card.tool}`).toBe(true);
        expect(changeSpec(t.card.tool), `${t.id}: ${t.card.tool}`).not.toBeNull();
      }
    }
  });
});
