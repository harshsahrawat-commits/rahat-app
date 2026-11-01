import { describe, expect, it } from "vitest";
import { CHILD_CHANGE_COPY, childChangeItems, childChangeKey, toChildChanges, type ChildChange } from "./child-changes";

const TODAY = "2026-11-10";
const PRIYA = { id: "priya", fullName: "Priya Singh" };

function change(over: Partial<ChildChange> = {}): ChildChange {
  return {
    kind: "moved",
    refId: "place-2",
    onDay: "2026-11-03",
    sectionLabel: "4-B",
    fromLabel: "4-A",
    classTeacher: "Kavita Rao",
    arrivedAt: "2026-11-02T18:30:00.000Z",
    ...over,
  };
}

describe("a parent told their child moved to another Section", () => {
  it("says where to, from where and when, and the new Section's Class teacher", () => {
    const [item] = childChangeItems(PRIYA, [change()], TODAY);
    expect(item).toEqual({
      key: "moved:priya:place-2",
      what: "Priya Singh moved to 4-B",
      detail: "From 4-A on 3 Nov 2026 · Class teacher: Kavita Rao",
      arrivedAt: "2026-11-02T18:30:00.000Z",
      href: "/parent/guide",
      action: CHILD_CHANGE_COPY.action,
    });
  });

  it("still reads plainly when the new Section has no Class teacher, or a label is missing", () => {
    const [item] = childChangeItems(PRIYA, [change({ classTeacher: null, sectionLabel: null, fromLabel: null })], TODAY);
    expect(item!.what).toBe("Priya Singh moved to another Section");
    expect(item!.detail).toBe("On 3 Nov 2026");
  });
});

describe("a parent told the Section has a new Class teacher", () => {
  it("names the teacher, the child, the Section and the first day", () => {
    const [item] = childChangeItems(PRIYA, [change({ kind: "class_teacher", refId: "resp-1", fromLabel: null, sectionLabel: "4-A", onDay: "2026-11-09" })], TODAY);
    expect(item).toMatchObject({
      key: "class-teacher:priya:resp-1",
      what: "Kavita Rao is Priya Singh's Class teacher",
      detail: "4-A, from 9 Nov 2026",
      href: "/parent/guide",
    });
  });

  it("is nothing without a teacher's name", () => {
    expect(childChangeItems(PRIYA, [change({ kind: "class_teacher", classTeacher: null })], TODAY)).toEqual([]);
  });
});

describe("how long a change stays", () => {
  it("is 30 days from the day it took effect: day 30 is in, day 31 out, a day ahead not yet", () => {
    expect(childChangeItems(PRIYA, [change({ onDay: "2026-10-12" })], TODAY)).toHaveLength(1);
    expect(childChangeItems(PRIYA, [change({ onDay: "2026-10-11" })], TODAY)).toHaveLength(0);
    expect(childChangeItems(PRIYA, [change({ onDay: "2026-11-11" })], TODAY)).toHaveLength(0);
  });

  it("keeps one key per change, so a cleared change stays cleared", () => {
    expect(childChangeKey("priya", { kind: "moved", refId: "place-2" })).toBe("moved:priya:place-2");
    expect(childChangeKey("priya", { kind: "class_teacher", refId: "resp-1" })).toBe("class-teacher:priya:resp-1");
  });
});

describe("the function's rows", () => {
  it("become changes, and a kind this app does not know is left out", () => {
    const row = { kind: "moved", ref_id: "p", on_day: "2026-11-03", section_label: "4-B", from_label: "4-A", class_teacher: null, arrived_at: "2026-11-02T18:30:00.000Z" };
    expect(toChildChanges([row, { ...row, kind: "renamed" }])).toEqual([
      { kind: "moved", refId: "p", onDay: "2026-11-03", sectionLabel: "4-B", fromLabel: "4-A", classTeacher: null, arrivedAt: "2026-11-02T18:30:00.000Z" },
    ]);
  });
});
