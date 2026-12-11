import { describe, expect, it } from "vitest";

/**
 * The email that carries a morning's questions (question-email.ts): the
 * introduction the first time, a few questions at most, how to stop and whom
 * to talk to, in Rahat's own voice, saying it is software and never a person.
 */

import { QUESTIONS_PER_PERSON } from "./night";
import { buildQuestionEmail, type QuestionEmailInput } from "./question-email";

const input = (over: Partial<QuestionEmailInput> = {}): QuestionEmailInput => ({
  schoolName: "Green Valley School",
  personName: "Mrs Sunita Sharma",
  askedBy: "Mrs Kapoor, the principal,",
  ownerName: "Harsh",
  first: true,
  questions: ["Is the lunch-duty rota followed today?", "Who signs  a half-day leave?"],
  ...over,
});

describe("the email of a morning's questions", () => {
  it("introduces Rahat the first time, then numbers the questions", () => {
    const email = buildQuestionEmail(input());
    expect(email).toEqual({
      ok: true,
      subject: "Green Valley School and Rahat: a few questions",
      text: [
        "Dear Mrs Sunita Sharma,",
        "",
        "I'm Rahat, the software Green Valley School will use for its daily work: attendance, leave, timetables, report cards and messages. Mrs Kapoor, the principal, asked me to learn how things are really done at Green Valley School before anything is set up, so that Rahat fits the school rather than the other way round.",
        "",
        "I have a few questions for you. Replying to this email is all it takes: write as much or as little as you like, and a photo of a form, a register or a rota is welcome too.",
        "",
        "1. Is the lunch-duty rota followed today?",
        "2. Who signs a half-day leave?",
        "",
        "What you tell me is used to set Rahat up. Nobody at the school is told who said what.",
        "",
        'If you would rather talk to a person, Harsh from Rahat\'s team would be glad to: just say so in your reply. If you would rather not get these emails, reply "stop" and I will stop.',
        "",
        "Thank you,",
        "Rahat",
        "",
      ].join("\n"),
    });
  });

  it("thanks the person after the first time, and asks one question without a number", () => {
    const email = buildQuestionEmail(input({ first: false, askedBy: "", questions: ["Which Saturdays are open?"] }));
    expect(email.ok).toBe(true);
    if (!email.ok) return;
    expect(email.subject).toBe("One more question from Rahat");
    expect(email.text).toContain("Thank you for your help so far. I have one question more about how things work at Green Valley School.");
    expect(email.text).toContain("\n\nWhich Saturdays are open?\n\n");
    expect(email.text).not.toContain("I'm Rahat, the software");
    expect(buildQuestionEmail(input({ first: false }))).toMatchObject({ ok: true, subject: "A few more questions from Rahat" });
  });

  it("never calls Rahat an agent, an assistant or AI, and never a person", () => {
    const email = buildQuestionEmail(input());
    if (!email.ok) throw new Error("expected an email");
    expect(email.text).not.toMatch(/\b(AI|agent|assistant|bot)\b/i);
    expect(email.text).not.toMatch(/\bI am a (person|human)\b|\bmy name is\b/i);
  });

  it("writes nothing with no question, more than a few, or without the school, the head or the owner", () => {
    expect(buildQuestionEmail(input({ questions: [" ", ""] }))).toEqual({ ok: false, reason: "no_questions" });
    const many = Array.from({ length: QUESTIONS_PER_PERSON + 1 }, (_, i) => `Question ${i}?`);
    expect(buildQuestionEmail(input({ questions: many }))).toEqual({ ok: false, reason: "too_many" });
    expect(buildQuestionEmail(input({ askedBy: " " }))).toEqual({ ok: false, reason: "missing_name" });
    expect(buildQuestionEmail(input({ askedBy: " , " }))).toEqual({ ok: false, reason: "missing_name" });
    expect(buildQuestionEmail(input({ ownerName: "" }))).toEqual({ ok: false, reason: "missing_name" });
    expect(buildQuestionEmail(input({ schoolName: "" }))).toEqual({ ok: false, reason: "missing_name" });
  });

  it("greets a person with no name written plainly", () => {
    const email = buildQuestionEmail(input({ personName: "  " }));
    expect(email.ok && email.text.startsWith("Hello,\n")).toBe(true);
  });
  it("closes an aside in who asked with a comma of its own, however the team typed it", () => {
    for (const askedBy of ["Mrs Kapoor, the principal", "Mrs Kapoor, the principal,", "  Mrs Kapoor,  the principal ,,", "Mrs Kapoor, the principal, ,", "Mrs Kapoor, the principal."]) {
      const email = buildQuestionEmail(input({ askedBy }));
      expect(email.ok && email.text, askedBy).toContain("Mrs Kapoor, the principal, asked me to learn");
    }
    const plain = buildQuestionEmail(input({ askedBy: "Mrs Kapoor" }));
    expect(plain.ok && plain.text).toContain("Mrs Kapoor asked me to learn");
  });
  // #1095: the full stop that ends an abbreviation belongs to it; only a stray one after a word is dropped.
  it("keeps the full stop that ends an abbreviation in who asked: \"Mr Rao, H.M.\" is written \"Mr Rao, H.M., asked me\"", () => {
    for (const [askedBy, written] of [
      ["Mr Rao, H.M.", "Mr Rao, H.M., asked me to learn"],
      ["Mr Rao, H.M.,", "Mr Rao, H.M., asked me to learn"],
      ["Mrs Kapoor, Sr. Sec.", "Mrs Kapoor, Sr. Sec., asked me to learn"],
      ["Mrs Kapoor, Sr. Sec. ,", "Mrs Kapoor, Sr. Sec., asked me to learn"],
      ["Mrs Rao, M.Ed.", "Mrs Rao, M.Ed., asked me to learn"],
      ["Mrs Sharma, A. K.", "Mrs Sharma, A. K., asked me to learn"],
      ["Mr Rao, Vice Prin.", "Mr Rao, Vice Prin., asked me to learn"],
    ] as const) {
      const email = buildQuestionEmail(input({ askedBy }));
      expect(email.ok && email.text, askedBy).toContain(written);
    }
  });
  it("still drops a stray full stop after a name or a word, even a short surname: \"Mrs Rao.\" is written \"Mrs Rao asked me\"", () => {
    const email = buildQuestionEmail(input({ askedBy: "Mrs Rao." }));
    expect(email.ok && email.text).toContain("Mrs Rao asked me to learn");
  });
});
