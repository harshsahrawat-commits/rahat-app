// The emails that tell a family its contact email changed (the review of
// #1560; the families plan, reading 5): the address Pooja signs in with is
// told what changed and what to do if it wasn't her, and the earlier contact
// email is never told the new one.

import { describe, expect, it } from "vitest";
import { contactEmailAskedMail, contactEmailChangedMail, contactEmailEndedMail } from "./contact-email-changed";

const at = { school: "Dev School", day: "22 December 2026" };

describe("telling a family that its contact email changed", () => {
  it("before the code goes out, names the address asked for, what would go there, and what to do if it wasn't Pooja", () => {
    const mail = contactEmailAskedMail({ ...at, asked: "pooja.work@mail.test" });
    expect(mail.subject).toBe("A new contact email was asked for at Dev School");
    expect(mail.text).toContain("On 22 December 2026, someone signed in to Rahat with this address asked to make pooja.work@mail.test your contact email at Dev School.");
    expect(mail.text).toContain("the codes to sign the school's forms");
    expect(mail.text).toContain("If this wasn't you or your family, tell the school's office.");
    expect(mail.text).not.toMatch(/https?:\/\//);
  });

  it("names the new address, what goes there, and what to do if it wasn't Pooja, with no link", () => {
    const mail = contactEmailChangedMail({ ...at, now: "pooja.work@mail.test" });
    expect(mail.subject).toBe("Your contact email at Dev School was changed");
    expect(mail.text).toContain("On 22 December 2026, your contact email at Dev School was changed to pooja.work@mail.test.");
    expect(mail.text).toContain("the codes to sign the school's forms");
    expect(mail.text).toContain("If this wasn't you or your family, sign in to Rahat, remove the contact email under Details on your child's page, and tell the school's office.");
    expect(mail.text).not.toMatch(/https?:\/\//);
  });

  it("says when it was removed, and that Rahat emails the sign-in address again", () => {
    const mail = contactEmailChangedMail({ ...at, now: null });
    expect(mail.subject).toBe("Your contact email at Dev School was removed");
    expect(mail.text).toContain("Rahat emails you at this address again.");
    expect(mail.text).toContain("If this wasn't you or your family, tell the school's office.");
  });

  it("tells the earlier address only that it stopped", () => {
    const mail = contactEmailEndedMail(at);
    expect(mail.subject).toBe("This is no longer your contact email at Dev School");
    expect(mail.text).toContain("On 22 December 2026, this address stopped being your contact email at Dev School.");
    expect(mail.text).not.toContain("@");
  });
});
