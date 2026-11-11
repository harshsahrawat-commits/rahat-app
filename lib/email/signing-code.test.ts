import { describe, expect, it } from "vitest";
import { buildSigningCode, type SigningCodeInput } from "./signing-code";

// The code to sign a document (the signing tail's S2).
const base: SigningCodeInput = {
  to: "ritu@dev-school.test",
  name: "Ritu Sharma",
  code: "042917",
  number: "DEV/TC/2026-27/0004",
  title: "Transfer certificate: Aarav Kumar",
  school: "Dev School",
};

describe("the email with a code to sign", () => {
  it("says what it signs, gives the code on its own line and how long it works", () => {
    const { subject, text } = buildSigningCode(base);
    expect(subject).toBe("Your code to sign DEV/TC/2026-27/0004");
    expect(text).toContain("Hello Ritu,");
    expect(text).toContain('Your code to sign DEV/TC/2026-27/0004, "Transfer certificate: Aarav Kumar", at Dev School is:');
    expect(text).toContain("\n\n042917\n\n");
    expect(text).toContain("within 10 minutes");
    expect(text).toContain("nothing is signed without the code");
  });

  it("carries no link to click (#3) and keeps Rahat's calm voice", () => {
    const { subject, text } = buildSigningCode(base);
    expect(text).not.toMatch(/https?:\/\//);
    expect(`${subject}\n${text}`).not.toMatch(/!|’/);
  });
});
