import { describe, expect, it } from "vitest";
import { buildChildNotJoiningEmail, type ChildNotJoiningEmailInput } from "./child-not-joining";

// The Class teacher's correction when an admission is taken back as entered in error (#575).
const base: ChildNotJoiningEmailInput = {
  to: "meera@dev-school.test",
  teacherName: "Meera Iyer",
  childName: "Anaya Kapoor",
  section: "8-A",
  school: "Dev School",
  signsIn: true,
};

describe("the Class teacher's correction about a child who is not joining", () => {
  it("says who is not joining which Section, that the office entered it by mistake, and that nothing is asked of the teacher", () => {
    const { subject, text } = buildChildNotJoiningEmail(base);
    expect(subject).toBe("Correction: Anaya Kapoor is not joining 8-A");
    expect(text).toBe(`Hi Meera,

Anaya Kapoor is not joining 8-A at Dev School after all. The office entered the admission by mistake and has taken it back.

Anaya is off 8-A's register and lists and no longer shows on your Rahat home. There is nothing you need to do.

Rahat`);
  });

  it("leaves out the Rahat home for a teacher who does not sign in", () => {
    const { text } = buildChildNotJoiningEmail({ ...base, signsIn: false });
    expect(text).toContain("Anaya is off 8-A's register and lists. There is nothing you need to do.");
    expect(text).not.toContain("Rahat home");
  });

  it("carries no link to click (#3)", () => {
    expect(buildChildNotJoiningEmail(base).text).not.toMatch(/https?:\/\//);
  });
});
