import { describe, expect, it } from "vitest";
import {
  bySection,
  classFamilyNotices,
  firstName,
  isOverdue,
  onRahatCount,
  WAITING_FAMILIES_WORDS,
  waitingFamiliesOf,
  type ClassFamilyNoticeRow,
  type WaitingFamily,
} from "./waiting-families";

/** A family's deadline item: who hasn't done it (requests, R10; docs/communication.md, decisions 11 and 19). */

const S3A = "aaaaaaaa-0000-4000-8000-00000000003a";
const S3B = "aaaaaaaa-0000-4000-8000-00000000003b";

const family = (over: Partial<WaitingFamily> = {}): WaitingFamily => ({
  studentId: "c1",
  name: "Aarav Sharma",
  sectionId: S3A,
  sectionLabel: "III-A",
  onRahat: true,
  ...over,
});

const notice = (over: Partial<ClassFamilyNoticeRow> = {}): ClassFamilyNoticeRow => ({
  notice_id: "n1",
  title: "Trip consent",
  body: "Please sign the consent form.",
  sender_name: "Priya Principal",
  audience_label: "Parents of the whole school",
  sent_at: "2026-11-02T05:00:00Z",
  due_on: "2026-11-14",
  lead_days: null,
  level: "waiting",
  reminded_at: null,
  families: 32,
  done: 28,
  ...over,
});

describe("the families a notice is waiting on", () => {
  it("reads the database's rows as they come, in its order", () => {
    expect(
      waitingFamiliesOf([
        { student_id: "c1", full_name: "Aarav Sharma", section_id: S3A, section_label: "III-A", on_rahat: true },
        { student_id: "c2", full_name: "Diya Patel", section_id: null, section_label: null, on_rahat: false },
      ]),
    ).toEqual([family(), family({ studentId: "c2", name: "Diya Patel", sectionId: null, sectionLabel: null, onRahat: false })]);
  });

  it("groups them by Section in that order, a child not placed today under its own heading", () => {
    const groups = bySection([
      family(),
      family({ studentId: "c2", name: "Diya Patel" }),
      family({ studentId: "c3", name: "Kabir Rao", sectionId: S3B, sectionLabel: "III-B" }),
      family({ studentId: "c4", name: "Meera Iyer", sectionId: null, sectionLabel: null }),
    ]);
    expect(groups.map((g) => [g.label, g.families.map((f) => f.studentId)])).toEqual([
      ["III-A", ["c1", "c2"]],
      ["III-B", ["c3"]],
      [WAITING_FAMILIES_WORDS.notPlaced, ["c4"]],
    ]);
  });

  it("counts those a reminder would reach: a parent on Rahat", () => {
    expect(onRahatCount([family(), family({ studentId: "c2", onRahat: false }), family({ studentId: "c3" })])).toBe(2);
    expect(onRahatCount([])).toBe(0);
  });
});

describe("Your Class: notices waiting on the Section's families", () => {
  it("keeps the notices some families haven't done, with the Section's families alone, the soonest deadline first", () => {
    const waiting = new Map([
      ["n1", [family(), family({ studentId: "c9", sectionId: S3B, sectionLabel: "III-B" })]],
      ["n2", [family({ studentId: "c2", name: "Diya Patel" })]],
    ]);
    const list = classFamilyNotices(
      [
        notice(),
        notice({ notice_id: "n2", title: "Fee form", due_on: "2026-11-10", level: "urgent", reminded_at: "2026-11-08T05:00:00Z" }),
        notice({ notice_id: "n3", title: "All done", families: 30, done: 30 }),
      ],
      waiting,
      S3A,
    );
    expect(list.map((n) => n.id)).toEqual(["n2", "n1"]);
    expect(list[0]).toMatchObject({ title: "Fee form", urgent: true, remindedAt: "2026-11-08T05:00:00Z", families: 32, done: 28 });
    expect(list[1]!.waiting.map((w) => w.studentId)).toEqual(["c1"]);
  });

  it("shows a notice with nobody named when the list of families can't be matched", () => {
    expect(classFamilyNotices([notice()], new Map(), S3A)[0]!.waiting).toEqual([]);
  });
});

describe("the words", () => {
  it("names a family by the child's first name, and counts families as a teacher would", () => {
    expect(firstName("Aarav Kumar Sharma")).toBe("Aarav");
    expect(WAITING_FAMILIES_WORDS.message).toBe("Message family");
    expect(WAITING_FAMILIES_WORDS.messageAria("Aarav Sharma")).toBe("Message family of Aarav");
    expect(WAITING_FAMILIES_WORDS.count(1)).toBe("1 family hasn't done it yet.");
    expect(WAITING_FAMILIES_WORDS.count(4)).toBe("4 families haven't done it yet.");
    expect(WAITING_FAMILIES_WORDS.section("III-A", 1)).toBe("III-A · 1 family");
    expect(WAITING_FAMILIES_WORDS.yourClass.left(4, 32, "III-A")).toBe("4 of 32 families in III-A haven't done it");
  });

  it("says overdue from the day after the deadline", () => {
    expect(isOverdue("2026-11-14", "2026-11-14")).toBe(false);
    expect(isOverdue("2026-11-14", "2026-11-15")).toBe(true);
  });

  it("carries no exclamation mark", () => {
    const all = JSON.stringify(WAITING_FAMILIES_WORDS) + WAITING_FAMILIES_WORDS.yourClass.intro("III-A") + WAITING_FAMILIES_WORDS.yourClass.none("III-A");
    expect(all).not.toMatch(/!/);
  });
});
