import { describe, expect, it } from "vitest";
import { buildParentWelcome, type ParentWelcomeInput } from "./parent-welcome";

const base: ParentWelcomeInput = {
  kind: "new",
  to: "ritika.kapoor@example.test",
  parentName: "Ritika Kapoor",
  childName: "Anaya Kapoor",
  school: "Sunrise School",
  className: "Class VIII",
  sessionName: "2026-27",
  appUrl: "https://app.userahat.com",
};

describe("the parent's welcome email", () => {
  it("says the sign-in is ready, how to sign in, and that the parent confirms the child, with no link", () => {
    const { subject, text } = buildParentWelcome(base);
    expect(subject).toBe("Sunrise School: your Rahat sign-in for Anaya");
    expect(text).toContain("Hello Ritika,");
    expect(text).toContain("Sunrise School has admitted Anaya Kapoor to Class VIII for 2026-27.");
    expect(text).toContain("Your Rahat sign-in is ready: it is this email address, ritika.kapoor@example.test.");
    expect(text).toContain("open app.userahat.com in a browser");
    expect(text).toContain("Rahat asks you to confirm that Anaya is your child.");
    expect(text).not.toMatch(/https?:\/\//);
  });

  it("adds the child to a sign-in the parent already has, and creates nothing new", () => {
    const { text } = buildParentWelcome({ ...base, kind: "existing" });
    expect(text).toContain("You already have a Rahat sign-in, and Anaya has been added to it.");
    expect(text).toContain("Next time you sign in at app.userahat.com");
    expect(text).not.toContain("is ready");
    expect(text).not.toMatch(/https?:\/\//);
  });

  it("says the admission without a Class or session it doesn't have", () => {
    expect(buildParentWelcome({ ...base, sessionName: "" }).text).toContain("Sunrise School has admitted Anaya Kapoor to Class VIII.");
    expect(buildParentWelcome({ ...base, className: "", sessionName: "" }).text).toContain("Sunrise School has admitted Anaya Kapoor.");
  });

  it("says the school gave the sign-in, not that it admitted the child, when the office gives it from the child's record", () => {
    const made = buildParentWelcome({ ...base, reason: "given" }).text;
    expect(made).toContain("Sunrise School has given you a Rahat sign-in for Anaya Kapoor. It is this email address, ritika.kapoor@example.test.");
    expect(made).toContain("Rahat asks you to confirm that Anaya is your child.");
    expect(made).not.toContain("admitted");
    const joined = buildParentWelcome({ ...base, kind: "existing", reason: "given" }).text;
    expect(joined).toContain("Sunrise School has added Anaya Kapoor to your Rahat sign-in.");
    expect(joined).toContain("Next time you sign in at app.userahat.com");
    expect(joined).not.toContain("admitted");
    for (const text of [made, joined]) expect(text).not.toMatch(/https?:\/\//);
  });
});
