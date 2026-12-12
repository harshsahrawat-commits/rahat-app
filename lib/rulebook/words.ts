/**
 * The words of School rules (audit F-045, Harsh's answer a of 8 December
 * 2026): the page where each member of staff reads the rules of their school
 * that apply to them, the ones its heads agreed in the week-two plan, and the
 * admin reads every line, the ones taken out too, and corrects them
 * (docs/adapting-plan.md, "The school's rulebook").
 *
 * The page promises only what Rahat does: the lines come from the plan the
 * heads agreed, nobody adds one here, and only the admin corrects one.
 */

export const RULEBOOK_MAX = 2000;

export const RULEBOOK_WORDS = {
  /** The page's heading, and its row in the side menu once that is added (Harsh's own name for the page, 8 December 2026). */
  heading: "School rules",
  intro: "The rules your school's heads agreed when your school started on Rahat, the ones that apply to you.",
  adminIntro:
    "Every rule your school's heads agreed when your school started on Rahat. Each member of staff reads the ones for them; you read them all, the ones taken out too, and only you can correct one.",
  none: "Your school has no rules written down in Rahat yet. The Rahat team writes them with your school's heads when the school starts on Rahat.",
  /** For anyone but the admin, who reads only the lines for them: true whether the school has none or none is theirs. */
  noneForYou: "No rules are written down for you in Rahat yet.",
  /** Where a line of how the school does things sits, after Rahat's own places. */
  procedures: "How this school does things",
  /** Who a line is for, under it on the admin's list. */
  forLabel: "For",
  everyone: "Everyone",
  /** A line for a kind of account or a responsibility the school no longer has in its lists. */
  unknownWho: "Someone no longer in the lists",
  forLine: (who: string) => `For: ${who}.`,
  appliedLine: (words: string) => `As agreed: ${words}`,
  takenOutLine: (day: string) => `Taken out on ${day}. Only you see it.`,
  correct: "Correct",
  save: "Save",
  saving: "Saving…",
  cancel: "Cancel",
  takeOut: "Take out",
  putBack: "Put back",
  /** The box the admin corrects a line's words in, read by a screen reader. */
  wordsLabel: "Rule",
  errors: {
    empty: "Write the rule first.",
    tooLong: "That is longer than 2,000 characters. Shorten it.",
    notAdmin: "Only the school's admin corrects a rule.",
    gone: "That rule is not in the rulebook. Reload the page.",
    whoFor: "Choose who the rule is for from the list.",
    failed: "Couldn't save it just now. Try again.",
    signIn: "Your sign-in has ended. Sign in again, then try once more.",
  },
} as const;
