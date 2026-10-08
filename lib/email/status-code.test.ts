import { describe, expect, it } from "vitest";
import { buildQuestionAnswered } from "./question-answered";
import { buildStatusCode } from "./status-code";

describe("a new private code's email (step 18)", () => {
  it("gives the code, says it replaces the old one and how to use it, with no link", () => {
    const { subject, text } = buildStatusCode({
      to: "neha@example.test",
      parentName: "Neha Sharma",
      childName: "Aarav Sharma",
      school: "Sunrise School",
      className: "Nursery",
      sessionName: "2027-28",
      reference: "ADM-7F3A-91C2",
      accessCode: "K7QM-2XDP",
    });
    expect(subject).toBe("Your new private code: Aarav Sharma, Nursery, Sunrise School");
    expect(text).toContain("Hello Neha,");
    expect(text).toContain("\n\nK7QM-2XDP\n\n");
    expect(text).toContain("With the reference number ADM-7F3A-91C2, it opens the application's own page");
    expect(text).toContain("The code you had before no longer works.");
    expect(text).toContain("If you didn't ask for a new code, you can ignore this email");
    expect(text).not.toMatch(/https?:\/\/|!|’/);
  });
});

describe("the school's answer to a question (step 18)", () => {
  it("gives the question and the answer as written, and where else it is, with no link", () => {
    const { subject, text } = buildQuestionAnswered({
      to: "neha@example.test",
      parentName: "Neha Sharma",
      childName: "Aarav Sharma",
      school: "Sunrise School",
      className: "Nursery",
      reference: "ADM-7F3A-91C2",
      question: "Why is our distance 50 and not 70?",
      answer: "Your address is in Rohini, which is 2 to 5 km away.\nIt is checked against the electricity bill you uploaded.",
    });
    expect(subject).toBe("The school's answer: Aarav Sharma, Nursery, Sunrise School");
    expect(text).toContain("Sunrise School's office has answered your question about Aarav Sharma's points.");
    expect(text).toContain("Your question:\nWhy is our distance 50 and not 70?");
    expect(text).toContain("The answer:\nYour address is in Rohini, which is 2 to 5 km away.\nIt is checked against the electricity bill you uploaded.");
    expect(text).toContain("with the reference number ADM-7F3A-91C2 and your private code");
    expect(text).not.toMatch(/https?:\/\//);
  });
});
