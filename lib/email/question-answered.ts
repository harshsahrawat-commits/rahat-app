/**
 * The school's answer to a family's question about its entry-level points
 * (docs/admissions.md, step 18): Delhi has schools answer by email or letter
 * (circular of 22 November 2025, paragraph 18). It goes to the email the
 * family chose for its Rahat sign-in, with the question and the answer, and
 * says the answer is on the application's own page too. It carries no link,
 * like every email Rahat sends. Pure builder plus a best-effort sender: the
 * answer is saved whether or not the email goes.
 */

import { sendEmail, type SendEmailResult } from "./resend";

export type QuestionAnsweredInput = {
  to: string;
  parentName: string;
  childName: string;
  school: string;
  className: string;
  reference: string;
  question: string;
  answer: string;
};

function firstNameOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.split(/\s+/)[0]! : "there";
}

export function buildQuestionAnswered(input: QuestionAnsweredInput): { subject: string; text: string } {
  const subject = `The school's answer: ${input.childName}, ${input.className}, ${input.school}`;
  const text = `Hello ${firstNameOf(input.parentName)},

${input.school}'s office has answered your question about ${input.childName}'s points.

Your question:
${input.question}

The answer:
${input.answer}

The answer is also on the application's own page, with the reference number ${input.reference} and your private code: scan the school's QR code and choose "Check your application".

Rahat, for ${input.school}`;
  return { subject, text };
}

export async function sendQuestionAnswered(input: QuestionAnsweredInput): Promise<SendEmailResult> {
  const { subject, text } = buildQuestionAnswered(input);
  return sendEmail({ to: input.to, subject, text });
}
