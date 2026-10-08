/**
 * The words of the office's Questions page (docs/admissions.md, step 18):
 * families' questions about their entry-level points, answered here and
 * emailed, kept as the school's register. Class and Section come from the
 * school's own words (lib/terms.ts). Plain sentences; a refusal says what to
 * do next.
 */

import type { Terms } from "@/lib/terms";

const questions = (n: number) => (n === 1 ? "1 question" : `${n} questions`);

export function questionsCopy(t: Terms) {
  return {
    title: "Questions from parents",
    back: "← Entry-level admissions",
    intro: `For the entry ${t.Classes}, families ask about their child's points from their application's own page, in the days the scheme set after each list (Delhi's circular of 22 November 2025, paragraph 18). Answer each one here: Rahat emails the answer to the family, and the questions and answers are kept as the school's register.`,
    correcting: "If a question shows a claim was checked wrongly, put the claim back to check in Checking claims. The corrected points count from the second list; the first list stays as it went up.",
    checkClaims: "Checking claims →",
    adminNote: "The office answers parents' questions; as the admin you can see them.",
    toAnswer: (n: number) => `To answer (${n})`,
    answered: (n: number) => `Answered (${n})`,
    none: "No questions yet.",
    noneOpen: "Nothing to answer.",
    summary: (open: number) => (open === 0 ? "Nothing to answer." : `${questions(open)} to answer.`),

    card: {
      asked: (when: string) => `Asked ${when}`,
      round: { first: "After the first list", second: "After the second list" } as Record<"first" | "second", string>,
      open: "Open the application",
      answerLabel: "Your answer",
      answerHint: "Rahat emails it to the family as it is. Up to 2,000 characters.",
      send: "Send the answer…",
      ask: "Send this answer to the family? It can't be changed once sent.",
      yes: "Send",
      cancel: "Cancel",
      done: (emailed: boolean) =>
        emailed ? "Answered and emailed to the family." : "Answered. The email couldn't go, so tell the family another way; the answer is on their application's page.",
      answeredBy: (when: string, name: string | null) => `Answered ${when}${name ? ` by ${name}` : ""}.`,
      emailed: "Emailed to the family.",
      notEmailed: "The email couldn't go: tell the family another way. The answer is on their application's page.",
    },

    errors: {
      notAllowed: "Only the staff who admit children answer parents' questions.",
      signIn: "Your sign-in has ended. Sign in again.",
      tryAgain: "Couldn't reach Rahat just now. Try again in a moment.",
      couldntSave: "Couldn't save. Try again in a moment.",
      answered: "Someone answered this question a moment ago. Reload the page.",
      invalid: "Write an answer of up to 2,000 characters.",
    },
  };
}

export type QuestionsCopy = ReturnType<typeof questionsCopy>;
