import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/settings/registry";
import { clockInWords, RAHAT_RULES, schoolBriefing, staffLine, type SchoolFacts } from "./briefing";

const school: SchoolFacts = {
  name: "Dev School",
  board: "CBSE",
  today: "2026-11-04",
  session: "2026-27",
  term: "Term 1",
  settings: { ...DEFAULT_SETTINGS, passMarkPercent: 33 },
  classes: [
    { name: "Class 4", sections: ["4-A", "4-B"] },
    { name: "Class 5", sections: [] },
  ],
};

describe("what Rahat is told at the start of a question", () => {
  it("says the school, today in words, the session and term, its words and settings, and its Classes", () => {
    expect(schoolBriefing(school)).toBe(
      [
        "School: Dev School (CBSE).",
        "Today is Wednesday, 4 November 2026, in India.",
        "Session 2026-27, Term 1.",
        'This school says "Class" and "Section". The pass mark is 33%.',
        "Quiet hours, when Rahat sends nothing: 9 pm to 6 am.",
        "Classes and their Sections this session:",
        "- Class 4: 4-A, 4-B",
        "- Class 5: no Sections",
      ].join("\n"),
    );
  });

  it("uses the school's own words for Class and Section", () => {
    const text = schoolBriefing({ ...school, settings: { ...DEFAULT_SETTINGS, termForClass: "Grade", termForSection: "Division" } });
    expect(text).toContain('This school says "Grade" and "Division".');
    expect(text).toContain("Grades and their Divisions this session:");
    expect(text).toContain("- Class 5: no Divisions");
  });

  it("says so when no session is set up, and leaves out a pass mark not set and Classes not made", () => {
    const text = schoolBriefing({ ...school, board: null, session: null, term: null, classes: [], settings: DEFAULT_SETTINGS });
    expect(text).toContain("School: Dev School.\n");
    expect(text).toContain('This school says "Class" and "Section".\n');
    expect(text).toContain("No session is set up yet.");
    expect(text).not.toContain("this session:");
  });

  it("writes the quiet hours as a person says them", () => {
    expect(clockInWords("21:00")).toBe("9 pm");
    expect(clockInWords("06:00")).toBe("6 am");
    expect(clockInWords("00:00")).toBe("12 am");
    expect(clockInWords("12:30")).toBe("12:30 pm");
    expect(clockInWords("07:05")).toBe("7:05 am");
  });

  it("gives one line about the member of staff asking", () => {
    expect(
      staffLine(
        {
          name: "Ritu Sharma",
          kind: "Teacher",
          post: "TGT",
          classTeacherOf: ["4-A"],
          teaches: [
            { subject: "Mathematics", sections: ["4-A", "4-B"] },
            { subject: "Science", sections: [] },
          ],
        },
        { termForClass: "Class" },
      ),
    ).toBe("You are answering Ritu Sharma, Teacher, TGT. Class teacher of 4-A. Teaches Mathematics in 4-A, 4-B; Science.");
    expect(staffLine({ name: null, kind: null, post: null, classTeacherOf: [], teaches: [] }, { termForClass: "Grade" })).toBe(
      "You are answering a member of staff.",
    );
  });

  it("tells Rahat to speak in its own name and never as an AI, an assistant or an agent", () => {
    expect(RAHAT_RULES).toMatch(/Call yourself Rahat\. Never call yourself an AI, an assistant, an agent, a bot or a model/);
    expect(RAHAT_RULES).toMatch(/never guess/);
    expect(RAHAT_RULES).toMatch(/4 November 2026/);
  });
});
