/**
 * The email that carries a morning's questions to one of the people the owner
 * chose (docs/adapting-plan.md, section 5.4): from Rahat, in its own name, a
 * short introduction the first time (who Rahat is, that the school's head
 * asked it to learn how things are done here, that a reply is all it takes),
 * then a few questions at a time, never a long form, and how to say stop.
 * This is the words of the plan's A9 with no sending and no database, built
 * ahead of the database slot like N1 to N8: A9 sends it, with the question
 * set's own reply address, once the owner has seen the morning's questions.
 *
 * Rahat writes as a considerate new colleague would (section 5.6, decision
 * 9): first person, warm and short. It says plainly that it is software and
 * never that it is a person, gives the owner's name for anyone who would
 * rather talk to one, and keeps the words agent, assistant and AI out. It
 * tells the person what is true of the case file (decisions 8 and 18): nobody
 * at the school is told who said what.
 *
 * Pure: no Supabase, no React, no sending.
 */

import { QUESTIONS_PER_PERSON } from "./night";

export type QuestionEmailInput = {
  schoolName: string;
  /** The person's name as the Rahat team wrote it: "Mrs Sunita Sharma". */
  personName: string;
  /** Who at the school asked Rahat to learn, as the owner words it: "Mrs Kapoor, the principal". */
  askedBy: string;
  /** The owner's name, for anyone who would rather talk to a person. */
  ownerName: string;
  /** True for the first email to this person: it opens with the introduction. */
  first: boolean;
  /** The morning's questions to this person, as the owner let them go. */
  questions: readonly string[];
};

export type QuestionEmail =
  | { ok: true; subject: string; text: string }
  /** No question to send, more than a few, or a blank name the email cannot do without. */
  | { ok: false; reason: "no_questions" | "too_many" | "missing_name" };

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

// Words a title is often cut short to, whose full stop is part of them ("Sr. Sec."). The list is short on purpose:
// a short surname is not one, so a stray full stop after "Mrs Rao." is still dropped.
const ABBREVIATIONS = new Set(["sr", "jr", "sec", "dr", "mr", "mrs", "ms", "prof", "asst", "dept", "prin", "hon", "smt"]);

/**
 * Who asked, without the stray commas, semicolons, colons and full stops the team may have typed at the end. The full
 * stop that ends an abbreviation stays ("Mr Rao, H.M." is not "Mr Rao, H.M"): an initialism or degree with a full stop inside (H.M., M.Ed.),
 * a single initial (A. K.), or one of the short title words above (#1095).
 */
function withoutStrayEnd(text: string): string {
  const trimmed = text.replace(/[\s,;:]+$/, "");
  if (!trimmed.endsWith(".")) return trimmed;
  const word = (trimmed.split(" ").pop() ?? "").replace(/\.+$/, "");
  const abbreviation = /^[A-Za-z]$/.test(word) || /^[A-Za-z]+(?:\.[A-Za-z]+)+$/.test(word) || ABBREVIATIONS.has(word.toLowerCase());
  return abbreviation ? trimmed.replace(/\.+$/, ".") : trimmed.replace(/[\s,.;:]+$/, "");
}

/** The subject and plain text of the email, or why it cannot be written. */
export function buildQuestionEmail(input: QuestionEmailInput): QuestionEmail {
  const questions = input.questions.map(tidy).filter((q) => q !== "");
  if (questions.length === 0) return { ok: false, reason: "no_questions" };
  if (questions.length > QUESTIONS_PER_PERSON) return { ok: false, reason: "too_many" };
  const school = tidy(input.schoolName);
  // "Mrs Kapoor, the principal" is written as the team types it; set before "asked me", an aside
  // like that is closed with a comma of its own ("Mrs Kapoor, the principal, asked me").
  const named = withoutStrayEnd(tidy(input.askedBy));
  const askedBy = named.includes(",") ? `${named},` : named;
  const owner = tidy(input.ownerName);
  if (!school || !owner || (input.first && !askedBy)) return { ok: false, reason: "missing_name" };

  const person = tidy(input.personName);
  const greeting = person ? `Dear ${person},` : "Hello,";
  const asking = questions.length === 1 ? "one question" : "a few questions";
  const list = questions.length === 1 ? questions : questions.map((q, i) => `${i + 1}. ${q}`);

  const opening = input.first
    ? [
        `I'm Rahat, the software ${school} will use for its daily work: attendance, leave, timetables, report cards and messages. ${askedBy} asked me to learn how things are really done at ${school} before anything is set up, so that Rahat fits the school rather than the other way round.`,
        `I have ${asking} for you. Replying to this email is all it takes: write as much or as little as you like, and a photo of a form, a register or a rota is welcome too.`,
      ]
    : [`Thank you for your help so far. I have ${asking} more about how things work at ${school}. A reply to this email, whenever it suits you, is all it takes.`];

  const text = [
    greeting,
    "",
    opening.join("\n\n"),
    "",
    list.join("\n"),
    "",
    "What you tell me is used to set Rahat up. Nobody at the school is told who said what.",
    "",
    `If you would rather talk to a person, ${owner} from Rahat's team would be glad to: just say so in your reply. If you would rather not get these emails, reply "stop" and I will stop.`,
    "",
    "Thank you,",
    "Rahat",
  ].join("\n");

  const subject = input.first ? `${school} and Rahat: ${asking}` : `${questions.length === 1 ? "One more question" : "A few more questions"} from Rahat`;
  return { ok: true, subject, text: `${text}\n` };
}
