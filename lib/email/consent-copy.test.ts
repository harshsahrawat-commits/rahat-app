import { describe, expect, it } from "vitest";
import { consentAsText, consentFill } from "@/lib/parent/consent";
import { TEST_WORDS_EN } from "@/lib/test-utils/consent-words";
import { buildConsentCopy, type ConsentCopyInput } from "./consent-copy";

const SUNITA = { id: "g-sunita", name: "Sunita Mehta", relation: "mother" };
const input = (over: Partial<ConsentCopyInput> = {}): ConsentCopyInput => ({
  language: { version: 1, language: "en", revision: 1, words: TEST_WORDS_EN },
  group: {
    schoolName: "Sunrise Public School",
    contact: { name: "Mr Verma", phone: "98100 00000", email: null },
    people: [SUNITA, { id: "g-vikram", name: "Vikram Mehta", relation: "father" }],
    children: ["Kabir Mehta", "Riya Mehta"].map((studentName, i) => ({
      studentId: String(i), studentName, schoolId: "s", schoolName: "Sunrise Public School", people: [SUNITA], contact: null, needsAnswer: true, answer: null,
    })),
  },
  who: SUNITA.id,
  agreed: true,
  at: "2027-05-14T05:00:00Z",
  ...over,
});

describe("the copy of the consent page a parent is emailed", () => {
  it("says who pressed Agree, on which day, and every word they read", () => {
    const { subject, text } = buildConsentCopy(input());
    expect(subject).toBe("Your answer to Sunrise Public School");
    expect(text).toMatch(/^On 14 May 2027, Sunita Mehta pressed "Agree" on this page:\n\nMay Sunrise Public School keep Kabir Mehta and Riya Mehta's record in Rahat\?/);
    expect(text).toContain("Mr Verma: 98100 00000.");
    expect(text).toContain("I am Kabir Mehta and Riya Mehta's mother and I am 18 or older.");
    expect(text).toMatch(/You can change your answer on any day\.\n\nRahat, for Sunrise Public School$/);
  });

  it("Sunita and Vikram Mehta share one sign-in: the copy names both where the page did, and only Sunita, who answered, in the first line and the tick", () => {
    const base = input();
    const { text } = buildConsentCopy(base);
    const page = consentAsText(TEST_WORDS_EN, consentFill(base.group, "en", null));
    expect(page).toContain("Sunita Mehta and Vikram Mehta, ");
    expect(text).toContain(page);
    expect(text).toMatch(/^On 14 May 2027, Sunita Mehta pressed "Agree"/);
    expect(text).toContain("I am Kabir Mehta and Riya Mehta's mother and I am 18 or older.");
  });

  it("a no says Don't agree, and says nothing of a tick the parent did not need", () => {
    const { text } = buildConsentCopy(input({ agreed: false }));
    expect(text).toContain('Sunita Mehta pressed "Don\'t agree"');
    expect(text).not.toContain("18 or older");
  });

  it("a school's name that breaks a line never breaks the subject", () => {
    const base = input();
    expect(buildConsentCopy({ ...base, group: { ...base.group, schoolName: "Sunrise\r\nBcc: x@y.example" } }).subject).toBe("Your answer to Sunrise Bcc: x@y.example");
  });
});
