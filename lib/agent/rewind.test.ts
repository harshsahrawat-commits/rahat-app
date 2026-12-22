import { describe, expect, it } from "vitest";
import { describeChanges, diffSnapshots, passed, rewindReport, unexplained, type RewindResult, type Snapshot } from "./rewind";
import { REWIND_CASES } from "./rewind-cases";
import { staffTools, type StaffToolContext } from "./tools";
import type { ServerSupabase } from "./tools/context";
import { parentTools, type ParentToolContext } from "./tools/parents";

const before: Snapshot = {
  attendance: { a1: { id: "a1", status: "present", marked_at: "t1", updated_at: "u1" }, a2: { id: "a2", status: "present", marked_at: "t1" } },
  class_levels: { c1: { id: "c1", name: "Class IV" } },
};

describe("diffSnapshots", () => {
  it("finds nothing between two equal readings, and ignores when a row was last written", () => {
    const after: Snapshot = structuredClone(before);
    after.attendance!.a1!.updated_at = "u2";
    expect(diffSnapshots(before, after)).toEqual([]);
  });

  it("names each row added, removed or changed, with the columns that changed, a table at a time", () => {
    const after: Snapshot = structuredClone(before);
    after.attendance!.a1!.status = "absent";
    after.attendance!.a1!.marked_at = "t2";
    delete after.attendance!.a2;
    after.class_levels!.c2 = { id: "c2", name: "Playgroup" };
    after.sections = { s1: { id: "s1", name: "A" } };
    const changes = diffSnapshots(before, after);
    expect(changes).toEqual([
      { table: "attendance", key: "a1", kind: "changed", columns: ["marked_at", "status"] },
      { table: "attendance", key: "a2", kind: "removed", columns: [] },
      { table: "class_levels", key: "c2", kind: "added", columns: [], row: { id: "c2", name: "Playgroup" } },
      { table: "sections", key: "s1", kind: "added", columns: [], row: { id: "s1", name: "A" } },
    ]);
    expect(describeChanges(changes)).toBe("attendance: 1 removed, 1 changed (marked_at, status); class_levels: 1 added; sections: 1 added");
  });

  it("counts a column that only says when the row was written once nothing is ignored", () => {
    const after: Snapshot = structuredClone(before);
    after.attendance!.a1!.updated_at = "u2";
    expect(diffSnapshots(before, after, [])).toEqual([{ table: "attendance", key: "a1", kind: "changed", columns: ["updated_at"] }]);
  });
});

describe("unexplained", () => {
  const changed = { table: "attendance", key: "a1", kind: "changed" as const, columns: ["marked_at"] };
  const added = (row: Record<string, unknown>) => ({ table: "teaching_groups", key: "g1", kind: "added" as const, columns: [], row });

  it("explains only the columns and rows the case names", () => {
    expect(unexplained([changed], undefined)).toEqual({ left: [changed], explained: false });
    expect(unexplained([changed], { columns: { attendance: ["marked_at"] }, why: "" })).toEqual({ left: [], explained: true });
    const more = { ...changed, columns: ["marked_at", "status"] };
    expect(unexplained([more], { columns: { attendance: ["marked_at"] }, why: "" }).left).toEqual([more]);
  });

  it("takes a row added only when it passes the case's test, so a group Undo should have closed and did not still fails", () => {
    const leaves = { rowsAdded: { teaching_groups: (r: Record<string, unknown>) => r.closed_on !== null }, why: "closed" };
    expect(unexplained([added({ closed_on: "2026-11-07" })], leaves).left).toEqual([]);
    expect(unexplained([added({ closed_on: null })], leaves).left).toHaveLength(1);
    expect(unexplained([added({})], { rowsAdded: { teaching_groups: true }, why: "" }).left).toEqual([]);
  });

  it("never explains a row removed", () => {
    const removed = { table: "teaching_groups", key: "g1", kind: "removed" as const, columns: [] };
    expect(unexplained([removed], { rowsAdded: { teaching_groups: true }, columns: { teaching_groups: ["name"] }, why: "" }).left).toEqual([removed]);
  });
});

describe("rewindReport", () => {
  const ok = { ok: true as const };
  const results: RewindResult[] = [
    { id: "add_to_diary", kind: "add_to_diary", who: "teacher", cannotUndo: false, carried: { ok: true, changed: "personal_memory: 1 added" }, inTime: ok, after: ok, colleague: [{ ok: true, note: "the teacher corrects it" }] },
    {
      id: "add_term",
      kind: "add_term",
      who: "admin",
      cannotUndo: false,
      carried: { ok: true, changed: "session_terms: 1 added" },
      inTime: ok,
      after: ok,
      colleague: [{ ok: false, why: "Undo answered undone, changed session_terms: 1 removed" }],
    },
    { id: "set_saturdays (the whole school's first)", kind: "set_saturdays", variant: "the whole school's first", who: "admin", cannotUndo: true, carried: { ok: true, changed: "calendar_weeks: 1 added" }, inTime: ok, after: null, colleague: [] },
  ];

  it("passes a case only when every scenario it ran passed", () => {
    expect(results.map(passed)).toEqual([true, false, true]);
  });

  it("counts the cases and the kinds, and puts each card in its table with what went wrong", () => {
    const md = rewindReport(results, { ranAt: "2026-11-07 12:00 UTC", commit: "abc1234", seconds: 30 });
    expect(md).toContain("**2 of 3 cases passed**, over 3 kinds of card");
    expect(md).toContain("| add_term | admin | session_terms: 1 added | yes | yes | **no**: Undo answered undone, changed session_terms: 1 removed |");
    expect(md).toContain("| set_saturdays (the whole school's first) | admin | calendar_weeks: 1 added | yes |");
    expect(md).toContain("yes (the teacher corrects it)");
  });
});

describe("the rewind run's cases", () => {
  it("are one or two of every kind, and a kind with two tells them apart", () => {
    const byKind = new Map<string, number>();
    for (const c of REWIND_CASES) byKind.set(c.kind, (byKind.get(c.kind) ?? 0) + 1);
    for (const [kind, n] of byKind) {
      expect(n, kind).toBeLessThanOrEqual(2);
      if (n === 2) expect(REWIND_CASES.filter((c) => c.kind === kind).every((c) => c.variant), kind).toBe(true);
    }
  });

  it("only ever have a colleague's change on a card that can be undone", () => {
    for (const c of REWIND_CASES) if (c.cannotUndo) expect(c.colleague, c.kind).toBeUndefined();
  });

  // The run hands each recorded call to its tool exactly as a model would, so
  // a call the tool's input check refuses never reaches the database: the
  // rewind gate would fail on it before testing anything (#1533's review).
  it("only ever record a call its tool's input check takes, a colleague's too", () => {
    const staff: StaffToolContext = { db: {} as ServerSupabase, userId: "u", schoolId: "s", slug: "dev-school", today: "2026-11-04", who: { admin: true, codes: [] }, sections: async () => [] };
    const family: ParentToolContext = { db: {} as ServerSupabase, schoolId: "s", today: "2026-11-04", children: async () => [] };
    const tools = [...staffTools(staff), ...parentTools(family)];
    const calls = REWIND_CASES.flatMap((c) => [
      { kind: c.kind, call: c.call },
      ...(c.again ? [{ kind: `${c.kind} (again)`, call: c.again }] : []),
      ...[c.colleague ?? []].flat().flatMap((o) => (o.again ? [{ kind: `${c.kind} (colleague)`, call: o.again }] : [])),
    ]);
    for (const { kind, call } of calls) {
      const tool = tools.find((t) => t.name === call.tool);
      expect(tool, `${kind}: ${call.tool}`).toBeDefined();
      const checked = tool!.input.safeParse(call.input);
      expect(checked.success, `${kind}: ${checked.success ? "" : checked.error.message}`).toBe(true);
    }
  });
});
