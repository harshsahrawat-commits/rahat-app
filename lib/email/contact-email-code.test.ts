// The email that checks a family's new contact email (the families plan,
// reading 5; audit F-011 b): it names the school, carries the six digits
// and no link, greets the parent by first name, and never names the child: a
// typing slip may have sent it to a stranger.

import { describe, expect, it } from "vitest";
import { buildContactEmailCode } from "./contact-email-code";

describe("the code that checks a family's new contact email", () => {
  it("tells Sunita Mehta the six digits to type on her child's page, without naming Kabir and with no link", () => {
    const mail = buildContactEmailCode({ to: "sunita.work@example.test", name: "Sunita Mehta", code: "042917", school: "Dev School" });
    expect(mail.subject).toBe("Your code to use this email with Dev School");
    expect(mail.text).toContain("Hello Sunita,");
    expect(mail.text).toContain("042917");
    expect(mail.text).toContain("your contact email at Dev School");
    expect(mail.text).toContain("your child's page in Rahat");
    expect(`${mail.subject} ${mail.text}`).not.toMatch(/Kabir|Mehta/);
    expect(mail.text).toContain("within 10 minutes");
    expect(mail.text).not.toMatch(/https?:\/\//);
  });

  it("greets a parent with no name on record as 'there'", () => {
    expect(buildContactEmailCode({ to: "a@b.test", name: " ", code: "000001", school: "Dev School" }).text).toContain("Hello there,");
  });
});
