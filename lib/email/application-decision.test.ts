import { describe, expect, it } from "vitest";
import { buildDeclineEmail, buildOfferEmail, type DecisionEmailInput } from "./application-decision";

const base: DecisionEmailInput = {
  to: "ritika@example.test",
  parentName: "Ritika Kapoor",
  childName: "Anaya Kapoor",
  school: "Sunrise School",
  className: "Class VIII",
  sessionName: "2026-27",
  reference: "ADM-5EED-0001",
};

describe("the emails after the office decides", () => {
  it("declines plainly, with the school's note only when there is one, and no link", () => {
    const plain = buildDeclineEmail(base);
    expect(plain.subject).toBe("Your application to Sunrise School: Anaya Kapoor");
    expect(plain.text).toContain("Hello Ritika,");
    expect(plain.text).toContain("Sunrise School is not able to offer Anaya Kapoor a place in Class VIII for 2026-27.");
    expect(plain.text).not.toContain("The school's note");
    expect(buildDeclineEmail({ ...base, reason: "  All seats in Class VIII are taken.  " }).text).toContain(
      "The school's note: All seats in Class VIII are taken.",
    );
    expect(plain.text).not.toMatch(/https?:\/\/|!/);
  });

  it("offers a seat from the waiting list and says how to take it", () => {
    const { subject, text } = buildOfferEmail(base);
    expect(subject).toBe("A seat for Anaya Kapoor at Sunrise School");
    expect(text).toContain("can now offer Anaya Kapoor a place in Class VIII for 2026-27, from the waiting list.");
    expect(text).toContain("contact the school's office soon and give your reference number, ADM-5EED-0001.");
    expect(text).not.toMatch(/https?:\/\/|!/);
  });
});
