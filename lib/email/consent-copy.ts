/**
 * The copy a parent is emailed of the page they answered: whether the school
 * may keep their child's record in Rahat (docs/parents-consent.md). It holds
 * every word they read, the button they pressed and the day, in the language
 * they read it in, so the family has the same proof as the school. Unlike
 * other Rahat emails it may carry a web address, the Data Protection Board's,
 * because the page itself must give it. Pure builder plus a best-effort sender.
 */

import { adultLine, consentAsText, consentDay, consentFill, fill, type ConsentGroup, type ConsentLanguage } from "@/lib/parent/consent";
import { sendEmail, type SendEmailResult } from "./resend";

export type ConsentCopyInput = {
  language: ConsentLanguage;
  group: Pick<ConsentGroup, "schoolName" | "contact" | "people" | "children">;
  /** The parent who answered, one of the group's people. */
  who: string;
  agreed: boolean;
  at: string;
};

export function buildConsentCopy({ language, group, who, agreed, at }: ConsentCopyInput): { subject: string; text: string } {
  const { words } = language;
  // The page names every parent of the sign-in, whoever answers; the lines about the press name the one who did.
  const page = consentAsText(words, consentFill(group, language.language, null));
  const names = consentFill(group, language.language, who);
  const all = { ...names, day: consentDay(at, language.language), answer: agreed ? words.answer.agree : words.answer.refuse };
  const person = group.people.find((p) => p.id === who) ?? null;
  // The line above the buttons is part of what a yes says; a no does not need it.
  const ticked = agreed ? adultLine(words, person, names) : null;
  return {
    // A subject is one line, whatever a name holds.
    subject: fill(words.copy.subject, all).replace(/\s+/g, " "),
    text: [fill(words.copy.opening, all), page, ...(ticked ? [ticked] : []), fill(words.copy.closing, all), `Rahat, for ${group.schoolName}`].join("\n\n"),
  };
}

export async function sendConsentCopy(to: string, input: ConsentCopyInput): Promise<SendEmailResult> {
  return sendEmail({ to, ...buildConsentCopy(input) });
}
