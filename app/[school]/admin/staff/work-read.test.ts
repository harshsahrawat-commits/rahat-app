import { describe, expect, it } from "vitest";
import { doesLine, type StaffWork, type TeachingItem } from "./work-read";

/**
 * The one line of what a person does, on the Staff list and their own page
 * (#400): Sections in the school's order of Classes, as the teacher's home page
 * reads them, and nothing from a group the admin has closed.
 */
const words = {
  teaches: (what: string) => `Teaches ${what}`,
  classTeacherOf: (section: string) => `Class teacher of ${section}`,
};

function teaching(id: string, sections: [string, number][], extra: Partial<TeachingItem> = {}): TeachingItem {
  return {
    id,
    groupId: `g-${id}`,
    subject: "Mathematics",
    sections: sections.map(([label]) => label).join(" and "),
    sectionList: sections.map(([label, place]) => ({ label, place })),
    groupName: null,
    closedOn: null,
    from: "2026-06-01",
    to: null,
    ...extra,
  };
}

describe("The Staff line of what a teacher does", () => {
  const today = "2026-10-27";

  it("lists Mrs Rao's Sections 4-A then 8-A although 8-A was given to her later", () => {
    const work: StaffWork = {
      teaching: [teaching("new", [["8-A", 14]], { from: "2026-10-01" }), teaching("old", [["4-A", 6]])],
      duties: [],
    };
    expect(doesLine(work, words, today)).toBe("Teaches Mathematics to 4-A and 8-A");
  });

  it("leaves out a group the admin closed, even when its teacher's last day is later", () => {
    const work: StaffWork = {
      teaching: [teaching("open", [["4-A", 6]]), teaching("closed", [["5-B", 9]], { closedOn: "2026-10-27", to: "2026-10-31" })],
      duties: [],
    };
    expect(doesLine(work, words, today)).toBe("Teaches Mathematics to 4-A");
  });
});
