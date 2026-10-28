import { describe, expect, it } from "vitest";
import { buildNewChildEmail, type NewChildEmailInput } from "./new-child";

// The Class teacher's note when a child joins their Section (docs/admissions.md, step 12).
const base: NewChildEmailInput = {
  to: "tarun@dev-school.test",
  teacherName: "Tarun Teacher Test",
  childName: "Riya Newfamily",
  section: "4-A",
  school: "Dev School",
  firstDay: "6 Oct 2026",
  later: false,
  midSession: true,
  signsIn: true,
  appUrl: "https://app.userahat.com",
};

describe("the Class teacher's note about a new child", () => {
  it("says who joined which Section, from when, partway through the session, and where to see them", () => {
    const { subject, text } = buildNewChildEmail(base);
    expect(subject).toBe("New in 4-A: Riya Newfamily");
    expect(text).toContain("Hi Tarun,");
    expect(text).toContain("Riya Newfamily has joined 4-A at Dev School, from 6 Oct 2026, partway through the session.");
    expect(text).toContain("You are 4-A's Class teacher, so the office has let you know.");
    expect(text).toContain('For 30 days you\'ll see Riya under "For your information" on your Rahat home, at app.userahat.com.');
    expect(text).toContain("Please help Riya settle in and catch up with what the class has already done.");
  });

  it("carries no link to click (#3)", () => {
    expect(buildNewChildEmail(base).text).not.toMatch(/https?:\/\//);
  });

  it("says plainly when the child starts with everyone, or on a later day", () => {
    const start = buildNewChildEmail({ ...base, midSession: false }).text;
    expect(start).toContain("from 6 Oct 2026.");
    expect(start).toContain("Please help Riya settle in.");
    const later = buildNewChildEmail({ ...base, later: true, midSession: false, firstDay: "1 Apr 2027" }).text;
    expect(later).toContain("Riya Newfamily joins 4-A at Dev School on 1 Apr 2027.");
  });

  it("leaves out the Rahat home for a teacher who doesn't sign in", () => {
    expect(buildNewChildEmail({ ...base, signsIn: false }).text).not.toContain("Rahat home");
  });

  it("keeps Rahat's calm voice", () => {
    for (const variant of [base, { ...base, midSession: false, signsIn: false }, { ...base, later: true }]) {
      const { subject, text } = buildNewChildEmail(variant);
      expect(`${subject}\n${text}`).not.toMatch(/!|’/);
    }
  });
});
