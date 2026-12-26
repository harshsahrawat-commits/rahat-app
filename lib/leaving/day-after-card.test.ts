import { describe, expect, it } from "vitest";
import { DAY_AFTER_WORDS, LOOSE_ORDER, leaverCardItem, looseLine, type LeaverCardRow } from "./day-after-card";

// The leaving plan's L14 answer key (/mnt/project-files/planning/leaving/L14-plan-3-dec.md):
// who has a card, from when and with how many things is the database's
// (leaver_cards(), tested on a real database in supabase/rls.integration.test.ts);
// these are the card's and the page's words.

const GUPTA = "00000000-0000-4000-8000-0000000000a1";
const row = (over: Partial<LeaverCardRow> = {}): LeaverCardRow => ({
  staff_id: GUPTA,
  name: "Sunita Gupta",
  left_on: "2026-12-31",
  things: 2,
  reached_as: "admin",
  reached_on: "2027-01-01",
  ...over,
});

describe("the day-after card in Waiting for you", () => {
  it("check 1: the admin's card on Friday 1 January names Mrs Gupta, her last day and the two things still pointing at her, and opens her page in School set-up", () => {
    expect(leaverCardItem("ngps", row())).toEqual({
      key: `leaver:${GUPTA}`,
      what: "Sunita Gupta left on 31 December 2026: 2 things still point at them",
      detail: "Nobody has taken them on yet. Give each to someone on their page.",
      dueOn: null,
      arrivedOn: "2027-01-01",
      arrived: "Reached you",
      urgent: false,
      href: `/ngps/admin/staff/${GUPTA}#still-pointing`,
      action: "Their page",
    });
  });

  it("check 5: the principal's card on Monday 4 January is the same one card, with Ask admin in place of opening School set-up", () => {
    const item = leaverCardItem("ngps", row({ reached_as: "principal", reached_on: "2027-01-04" }));
    expect(item.what).toBe("Sunita Gupta left on 31 December 2026: 2 things still point at them");
    expect(item.key).toBe(`leaver:${GUPTA}`);
    expect(item.arrivedOn).toBe("2027-01-04");
    expect(item.action).toBe("Ask admin");
    expect(item.href).toBe(`/ngps/messages/new?leaver=${GUPTA}`);
    expect(item.href).not.toContain("/admin/");
  });

  it("check 8: Mr Verma's card counts his headship of Finance and its Payslips job the same way", () => {
    expect(leaverCardItem("ngps", row({ name: "Rohit Verma" })).what).toBe("Rohit Verma left on 31 December 2026: 2 things still point at them");
  });

  it("says one thing in the singular, and names someone with no name on record as a member of staff", () => {
    expect(leaverCardItem("ngps", row({ things: 1, name: "  " })).what).toBe("A member of staff left on 31 December 2026: 1 thing still points at them");
  });
});

describe("what still points at a leaver, on their page in School set-up", () => {
  it("check 1: lists 7-B's Hindi and 6-B's Class teacher post, each with what the admin can do", () => {
    expect(DAY_AFTER_WORDS.heading("Sunita Gupta", 2)).toBe("2 things still point at Sunita Gupta");
    expect(looseLine({ kind: "lesson", lesson: "Hindi, 7-B" })).toEqual({
      what: "Hindi, 7-B, which they taught",
      then: "Nobody teaches it after them, so it runs only with a substitute each time: give it a teacher on the timetable.",
    });
    expect(looseLine({ kind: "classTeacher", section: "6-B" })).toEqual({
      what: "Class teacher of 6-B",
      then: "6-B has no Class teacher after them: choose one.",
    });
  });

  it("check 8: lists Mr Verma's headship of Finance and its Payslips job, for the Departments page", () => {
    expect(looseLine({ kind: "head", dept: "Finance" })).toEqual({
      what: "Head of Finance",
      then: "Finance has no head after them: name one on the Departments page.",
    });
    expect(looseLine({ kind: "job", title: "Payslips", dept: "Finance" })).toEqual({
      what: "Payslips in Finance",
      then: "Nobody holds it after them, so its work reaches Finance as a whole: give it to someone on the Departments page.",
    });
  });

  it("opens a sentence about the Office with a capital letter", () => {
    expect(looseLine({ kind: "head", dept: "the Office" }).then).toBe("The Office has no head after them: name one on the Departments page.");
    expect(looseLine({ kind: "job", title: "Fee receipts", dept: "the Office" }).what).toBe("Fee receipts in the Office");
  });

  it("names the Chess Club nobody has been in charge of since Mrs Gupta left, and where the admin adds someone", () => {
    expect(looseLine({ kind: "studentGroup", name: "Chess Club", of: "club" })).toEqual({
      what: "Chess Club, a club they were in charge of",
      then: "Nobody is in charge of it after them: add someone in Clubs, houses and teams, in School set-up.",
    });
  });

  it("has a line for every kind the database counts", () => {
    for (const kind of LOOSE_ORDER) {
      const item =
        kind === "lesson"
          ? { kind, lesson: "Hindi, 7-B" }
          : kind === "classTeacher"
            ? { kind, section: "6-B" }
            : kind === "studentGroup"
              ? { kind, name: "Chess Club", of: "club" }
            : kind === "head"
              ? { kind, dept: "Finance" }
              : kind === "job"
                ? { kind, title: "Payslips", dept: "Finance" }
                : kind === "substitution"
                  ? { kind, lesson: "Hindi, 7-B", on: "2027-01-04" }
                  : kind === "signature"
                    ? { kind, title: "Aarav's TC" }
                    : { kind };
      const line = looseLine(item as Parameters<typeof looseLine>[0]);
      expect(line.what.length, kind).toBeGreaterThan(0);
      expect(line.then.length, kind).toBeGreaterThan(0);
    }
  });

  it("the principal's Ask admin names the leaver, the day and the count, never what the things are", () => {
    const c = DAY_AFTER_WORDS.compose;
    expect(c.heading("Sunita Gupta")).toBe("Ask the admin about Sunita Gupta");
    expect(c.intro("Sunita Gupta", "2026-12-31", 2)).toBe(
      "Sunita Gupta left on 31 December 2026, and 2 things still point at them that nobody has taken on. The admin gives each to someone in School set-up.",
    );
    expect(c.title("Sunita Gupta")).toBe("After Sunita Gupta left");
    expect(c.intro("a member of staff", "2026-12-31", 1)).toBe(
      "A member of staff left on 31 December 2026, and 1 thing still points at them that nobody has taken on. The admin gives each to someone in School set-up.",
    );
  });
});
