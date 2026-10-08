import { describe, expect, it } from "vitest";
import { buildApplicationReceived, type ApplicationReceivedInput } from "./application-received";

const base: ApplicationReceivedInput = {
  to: "neha@example.test",
  parentName: "Neha Sharma",
  childName: "Aarav Sharma",
  school: "Sunrise School",
  className: "Class VIII",
  sessionName: "2026-27",
  reference: "ADM-7F3A-91C2",
  kind: "application",
  reason: null,
};

describe("the email after the admission form", () => {
  it("gives the reference, the Class and session, and what happens next, with no link", () => {
    const { subject, text } = buildApplicationReceived(base);
    expect(subject).toBe("Application received: Aarav Sharma, Class VIII, Sunrise School");
    expect(text).toContain("Hello Neha,");
    expect(text).toContain("Sunrise School has received the admission application for Aarav Sharma, for Class VIII in 2026-27.");
    expect(text).toContain("Your reference number is ADM-7F3A-91C2.");
    expect(text).toContain("a Rahat sign-in for this email address, neha@example.test.");
    expect(text).not.toMatch(/https?:\/\//);
    expect(text).not.toMatch(/!/);
  });

  it("says why it is the waiting list", () => {
    const full = buildApplicationReceived({ ...base, kind: "waiting_list", reason: "full" });
    expect(full.subject).toBe("Waiting list: Aarav Sharma, Class VIII, Sunrise School");
    expect(full.text).toContain("on the waiting list for Class VIII in 2026-27, because the Class is at capacity right now.");
    expect(full.text).toContain("If a seat opens");
    expect(buildApplicationReceived({ ...base, kind: "waiting_list", reason: "closed" }).text).toContain(
      "because the school is not taking applications right now.",
    );
    expect(buildApplicationReceived({ ...base, kind: "waiting_list", reason: "not_yet" }).text).toContain(
      "because the school has not opened this Class's seats yet.",
    );
  });

  it("for an entry-level application, says the claims are checked against the proofs, the originals come at admission, and the day of the first list (#276)", () => {
    const { text } = buildApplicationReceived({ ...base, className: "Nursery", firstList: "2027-01-23" });
    expect(text).toContain("The school checks each claim for points against the proof you uploaded;");
    expect(text).toContain("if your child is offered a seat, bring the original papers when you come to complete the admission.");
    expect(text).toContain("Its first list, with every applicant's points, is on 23 Jan 2027.");
    expect(text).not.toContain("so bring them when it asks");
    expect(text).not.toContain("will look at the application");
  });

  it("gives the private code for the application's own page, with no link (step 18)", () => {
    const { text } = buildApplicationReceived({ ...base, accessCode: "K7QM-2XDP" });
    expect(text).toContain("Your private code is K7QM-2XDP. With the reference number it opens your application's own page");
    expect(text).toContain('scan the school\'s QR code and choose "Check your application". Keep the code to yourself.');
    expect(text).not.toMatch(/https?:\/\//);
    expect(buildApplicationReceived(base).text).not.toContain("private code");
  });
});
