import { describe, expect, it } from "vitest";
import { fieldChip, layoutNeeds } from "./fields";

/** What a page needs before Rahat can fill it in: a child, a term, or only the school's own records. */

describe("what a page needs to be filled in", () => {
  const page = (...keys: string[]) => ({ type: "doc", content: [{ type: "paragraph", content: keys.map((k) => fieldChip(k)) }] });

  it("needs nothing for a page of the school's own records, such as a circular", () => {
    expect(layoutNeeds(page("card.school", "card.today", "card.number", "card.principal", "card.session"))).toEqual({ child: false, term: false });
    expect(layoutNeeds({ type: "doc", content: [] })).toEqual({ child: false, term: false });
  });

  it("needs a child, and no term, for a certificate", () => {
    expect(layoutNeeds(page("card.today", "child.name", "child.father", "child.class", "child.date_of_birth"))).toEqual({ child: true, term: false });
  });

  it("needs a child and a term for anything about a term", () => {
    for (const key of ["attendance.present", "subjects.marks", "assessments.name", "areas.level", "words.class_teacher", "card.period", "card.report", "card.class_teacher"]) {
      expect(layoutNeeds(page("card.school", key)), key).toEqual({ child: true, term: true });
    }
  });

  it("ignores a record Rahat doesn't know", () => {
    expect(layoutNeeds({ type: "doc", content: [{ type: "paragraph", content: [{ type: "field", attrs: { key: "child.house", label: "House" } }] }] })).toEqual({ child: false, term: false });
  });
});
