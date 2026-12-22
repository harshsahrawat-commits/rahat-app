import { describe, expect, it } from "vitest";
import type { NewChild } from "@/lib/school/new-in-my-classes";
import { INFO_DAYS, arrivedOn, infoInOrder, isNewTo, keepHyphenatedWhole, type InfoItem } from "./information";
import { newChildItem } from "./new-child-item";

const item = (key: string, arrivedAt: string, what = key): InfoItem => ({
  key,
  what,
  detail: null,
  arrivedAt,
  href: "/dev-school",
  action: "Open",
});

describe("For your information", () => {
  it("keeps an item 30 days (Q4, the owner, 27 October 2026)", () => {
    expect(INFO_DAYS).toBe(30);
  });

  it("tags as New what arrived after the previous visit ended, and everything before a first visit has ended", () => {
    const visitEnded = "2026-10-27T09:00:00.000Z";
    expect(isNewTo(item("a", "2026-10-27T09:30:00.000Z"), visitEnded)).toBe(true);
    expect(isNewTo(item("b", "2026-10-27T09:00:00.000Z"), visitEnded)).toBe(false);
    expect(isNewTo(item("c", "2026-10-20T04:00:00.000Z"), visitEnded)).toBe(false);
    expect(isNewTo(item("c", "2026-10-20T04:00:00.000Z"), null)).toBe(true);
  });

  it("never tags as New a notice they have already opened (Harsh, 22 December 2026)", () => {
    const opened = { ...item("a", "2026-10-27T09:30:00.000Z"), read: true };
    expect(isNewTo(opened, "2026-10-27T09:00:00.000Z")).toBe(false);
    expect(isNewTo(opened, null)).toBe(false);
  });

  it("leaves out what the person cleared, and puts the newest first", () => {
    const items = [
      item("older", "2026-10-20T04:00:00.000Z"),
      item("cleared", "2026-10-27T04:00:00.000Z"),
      item("newest", "2026-10-28T04:00:00.000Z"),
    ];
    expect(infoInOrder(items, new Set(["cleared"])).map((i) => i.key)).toEqual(["newest", "older"]);
    expect(items.map((i) => i.key)).toEqual(["older", "cleared", "newest"]);
  });
});

describe("a child new to the person's classes", () => {
  const riya: NewChild = {
    studentId: "s1",
    name: "Riya Sharma",
    sectionLabel: "4-A",
    kind: "joined",
    since: "2026-10-06",
    midSession: true,
    movedFrom: null,
    yourClass: true,
    arrivedAt: "2026-10-06T05:00:00.000Z",
  };

  it("says who joined which class and when, and opens the child's record", () => {
    expect(newChildItem("dev-school", riya)).toEqual({
      key: "new-child:s1:joined:2026-10-06",
      what: "Riya Sharma joined 4-A",
      detail: "Your class · Joined 6 Oct 2026, mid-session",
      arrivedAt: "2026-10-06T05:00:00.000Z",
      href: "/dev-school/students/s1",
      action: "Open record",
    });
  });

  it("says where a moved child came from, and leaves out 'your class' for a class the person only teaches", () => {
    const ira = newChildItem("dev-school", { ...riya, kind: "moved", since: "2026-10-03", midSession: false, movedFrom: "4-B", yourClass: false });
    expect(ira).toMatchObject({ key: "new-child:s1:moved:2026-10-03", what: "Riya Sharma moved into 4-A", detail: "From 4-B on 3 Oct 2026" });
  });

  it("is a new item when the same child later moves again", () => {
    const joined = newChildItem("dev-school", riya).key;
    const moved = newChildItem("dev-school", { ...riya, kind: "moved", since: "2026-10-20", movedFrom: "4-B" }).key;
    expect(moved).not.toBe(joined);
  });
});

describe("an item's line in a narrow row", () => {
  it("keeps a hyphenated word whole and the rest free to wrap (the owner, 28 October 2026)", () => {
    expect(keepHyphenatedWhole("Your class · Joined 25 Oct 2026, mid-session")).toEqual([
      { text: "Your class · Joined 25 Oct 2026, ", whole: false },
      { text: "mid-session", whole: true },
    ]);
    expect(keepHyphenatedWhole("From 4-B on 3 Oct 2026")).toEqual([
      { text: "From ", whole: false },
      { text: "4-B", whole: true },
      { text: " on 3 Oct 2026", whole: false },
    ]);
  });

  it("gives back the line unchanged when joined, and a line with no hyphenated word as one free part", () => {
    for (const line of ["Riya Newchild joined 4-A", "Ira Rao moved into 10-C", "a - b", "Your class", "4-A", ""]) {
      expect(keepHyphenatedWhole(line).map((p) => p.text).join("")).toBe(line);
    }
    expect(keepHyphenatedWhole("Your class")).toEqual([{ text: "Your class", whole: false }]);
    expect(keepHyphenatedWhole("a - b")).toEqual([{ text: "a - b", whole: false }]);
    expect(keepHyphenatedWhole("")).toEqual([]);
  });
});

describe("the day a parent's item arrived (F-076: no visit is recorded, so no New tag)", () => {
  it("names India's day, so an item that arrived at 11 pm UTC on 20 December shows 21 Dec", () => {
    expect(arrivedOn("2026-12-20T23:00:00.000Z")).toMatch(/^21 Dec 2026$/);
    expect(arrivedOn("2026-12-20T10:00:00.000Z")).toMatch(/^20 Dec 2026$/);
    expect(arrivedOn("")).toBe("");
  });
});
