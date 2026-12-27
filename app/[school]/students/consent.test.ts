import { describe, expect, it } from "vitest";
import { termsFor } from "@/lib/terms";
import { UNPLACED } from "./confirmation";
import { consentLines, familyAsked, officeConsent } from "./consent";
import { studentsCopy } from "./copy";
import type { ClassRow } from "./read";

const section = (id: string, label: string) => ({ id, label, count: 40, ids: [] });
const classes: ClassRow[] = [
  { name: "Class 3", sections: [section("3a", "3-A")] },
  { name: "Class 4", sections: [section("4a", "4-A"), section("4b", "4-B")] },
];
const row = (section_id: string | null, children: string[], waiting: string[] = [], not_agreed: string[] = []) => ({ section_id, children, waiting, not_agreed });
const copy = studentsCopy(termsFor({ termForClass: "Class", termForSection: "Section" })).consent;

describe("Who has agreed, on Mrs Gupta's Students page (office; the owner's option A, 22 December 2026)", () => {
  const rows = [row(null, ["diya"], ["diya"]), row("4a", ["aarav", "kabir", "meera"], ["meera"], ["kabir"]), row("3a", ["riya"])];

  it("lists each Section in the page's order: who said no, who has not answered, and nobody else", () => {
    expect(consentLines(classes, rows, "In no Section yet")).toEqual([
      { key: "3a", label: "3-A", count: 1, notAgreed: [], waiting: [] },
      { key: "4a", label: "4-A", count: 3, notAgreed: ["kabir"], waiting: ["meera"] },
      { key: UNPLACED, label: "In no Section yet", count: 1, notAgreed: [], waiting: ["diya"] },
    ]);
  });

  it("leaves out a Section she does not admit children for, and shows nothing while no family is asked", () => {
    expect(consentLines(classes, [row("3a", ["riya"])], "In no Section yet").map((l) => l.label)).toEqual(["3-A"]);
    expect(consentLines(classes, [], "In no Section yet")).toEqual([]);
  });

  it("says a no before a missing answer, and never calls a Section all agreed while one is missing", () => {
    expect(copy.line("3-A", 0, 0, 38)).toBe("3-A: all 38 agreed");
    expect(copy.line("4-A", 1, 2, 40)).toBe("4-A: 1 not agreed, 2 not answered, of 40");
    expect(copy.line("4-B", 0, 40, 40)).toBe("4-B: 40 not answered, of 40");
    expect(copy.line("4-B", 3, 0, 40)).toBe("4-B: 3 not agreed, of 40");
  });
});

describe("Kabir's record, for Mrs Gupta (office)", () => {
  const answer = (id: string, parent_name: string, relation: string, agreed: boolean, answered_at: string, version: number, stands: boolean) => ({
    answer_id: id, parent_name, relation, agreed, answered_at, version, language: "en", revision: 1, stands,
    signed_on: null, recorded_by_name: null, storage_path: null, content_type: null, can_mark_mistake: false,
  });
  const SUNITA_YES = answer("1", "Sunita Mehta", "mother", true, "2027-05-14T05:00:00Z", 1, false);
  const SUNITA_NO = answer("2", "Sunita Mehta", "mother", false, "2027-06-02T05:00:00Z", 1, true);
  const VIKRAM_YES = answer("3", "Vikram Mehta", "father", true, "2027-05-20T05:00:00Z", 1, true);

  it("each parent's answer that stands is a line, and the ones they replaced are kept under Earlier", () => {
    expect(officeConsent([SUNITA_NO, VIKRAM_YES, SUNITA_YES], 1)).toEqual({
      waiting: false,
      standing: ["Not agreed by Sunita Mehta (mother), 2 June 2027", "Agreed by Vikram Mehta (father), 20 May 2027"],
      earlier: ["Agreed by Sunita Mehta (mother), 14 May 2027"],
    });
  });

  it("with no answer he reads Not answered, and nothing at all while no family is asked", () => {
    expect(officeConsent([], 1)).toEqual({ waiting: true, standing: [], earlier: [] });
    expect(officeConsent([], null)).toBeNull();
  });

  it("once the page changes what is kept, the old answers stand but he reads Not answered until a parent answers the new page", () => {
    expect(officeConsent([VIKRAM_YES], 2)).toMatchObject({ waiting: true, standing: ["Agreed by Vikram Mehta (father), 20 May 2027"] });
    expect(officeConsent([answer("4", "Sunita Mehta", "mother", true, "2028-04-03T05:00:00Z", 2, true), VIKRAM_YES], 2)).toMatchObject({ waiting: false });
  });
});

describe("whether Kabir's parents are still asked, for the office's page (parent_consents() decides the same)", () => {
  const kabir = { archived: false, leftOn: null as string | null, readsLastDay: true, placedToday: true, familyDays: 90, today: "2027-05-14" };

  it("while he is at the school, and for the 90 days after his last day, when his family still opens Rahat", () => {
    expect(familyAsked(kabir)).toBe(true);
    expect(familyAsked({ ...kabir, leftOn: "2027-05-07", placedToday: false })).toBe(true);
    expect(familyAsked({ ...kabir, leftOn: "2027-02-13", placedToday: false })).toBe(true);
    expect(familyAsked({ ...kabir, leftOn: "2027-02-12", placedToday: false })).toBe(false);
  });

  it("not once his record is archived, and by his Section where the person may not read his last day", () => {
    expect(familyAsked({ ...kabir, archived: true })).toBe(false);
    expect(familyAsked({ ...kabir, readsLastDay: false })).toBe(true);
    expect(familyAsked({ ...kabir, readsLastDay: false, placedToday: false })).toBe(false);
  });
});
