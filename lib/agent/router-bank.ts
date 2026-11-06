/**
 * Thirty-three labelled first questions for the router (the gate in
 * docs/rahat-bar.md, section 9: "30 labelled first messages: every job that
 * drafts or changes reaches Sonnet 5.5"), across the kinds of person who
 * type into the bar, in the school's own words. Made up, like all of Rahat's
 * data before the first pilot school. `router.live.test.ts` sends them to
 * JEV by hand; nothing else reads them.
 *
 * A question that is both a count and a job (24) is labelled a job, and a
 * long one that also drafts (30) is labelled long: both go to Sonnet.
 */

import type { RouteKind } from "./router";

export type BankQuestion = {
  id: number;
  who: "teacher" | "principal" | "admin" | "office" | "parent";
  words: string;
  expected: RouteKind;
};

export const ROUTER_BANK: readonly BankQuestion[] = [
  { id: 1, who: "teacher", words: "Open 8-B's register", expected: "go" },
  { id: 2, who: "principal", words: "Take me to the notices page", expected: "go" },
  { id: 3, who: "admin", words: "Show me School set-up", expected: "go" },
  { id: 4, who: "teacher", words: "Go to 4-A's report cards", expected: "go" },
  { id: 5, who: "parent", words: "Open the school calendar", expected: "go" },

  { id: 6, who: "teacher", words: "Is Aarav Sharma in school today?", expected: "fact" },
  { id: 7, who: "parent", words: "When is the next PTM?", expected: "fact" },
  { id: 8, who: "teacher", words: "What did Diya get in the Maths unit test?", expected: "fact" },
  { id: 9, who: "office", words: "Who is the Class teacher of 6-C?", expected: "fact" },
  { id: 10, who: "teacher", words: "Is Friday a holiday?", expected: "fact" },
  { id: 11, who: "parent", words: "Has my son's report card come?", expected: "fact" },

  { id: 12, who: "teacher", words: "Who in 3-A was absent more than twice in October?", expected: "count" },
  { id: 13, who: "principal", words: "Which Sections have not marked attendance today?", expected: "count" },
  { id: 14, who: "principal", words: "How many children in Class 9 are below the pass mark in Science?", expected: "count" },
  { id: 15, who: "principal", words: "List the teachers who have not entered marks for the half-yearly exam", expected: "count" },
  { id: 16, who: "teacher", words: "Compare 7-A and 7-B in the English unit test", expected: "count" },
  { id: 17, who: "office", words: "Which parents have not read the sports day notice?", expected: "count" },

  { id: 18, who: "teacher", words: "Draft notes to the parents of the children absent all week", expected: "job" },
  { id: 19, who: "teacher", words: "Put these marks in for 5-B Hindi: Aarav 18, Diya 20, Kabir 15", expected: "job" },
  { id: 20, who: "teacher", words: "Mark Riya absent today", expected: "job" },
  { id: 21, who: "principal", words: "Write a notice about school closing early on Friday", expected: "job" },
  { id: 22, who: "teacher", words: "Add a remark on Kabir's report card that his handwriting has improved", expected: "job" },
  { id: 23, who: "office", words: "Send Class 10 parents a reminder that the fee is due on the 10th", expected: "job" },
  { id: 24, who: "teacher", words: "Who in 3-A was absent more than twice in October? Draft notes to their parents.", expected: "job" },
  { id: 25, who: "admin", words: "Add Neha Gupta as the Maths teacher for 8-A and 8-B", expected: "job" },
  // Questions that keep something for the person rather than change the
  // school's records (#621): read as only looking until the Noul named them.
  { id: 31, who: "teacher", words: "Remind me to call Aarav's mother next Friday.", expected: "job" },
  { id: 32, who: "parent", words: "Note that Aarav's fees are due on Friday.", expected: "job" },
  { id: 33, who: "teacher", words: "Every Friday at 3 pm, tell me which of my tests still have missing marks.", expected: "job" },

  { id: 26, who: "teacher", words: "How is 4-A doing this term, subject by subject?", expected: "long" },
  { id: 27, who: "principal", words: "Give me a full picture of Class 10's half-yearly results", expected: "long" },
  { id: 28, who: "principal", words: "How has attendance changed across the school since July, and which Sections need attention?", expected: "long" },
  { id: 29, who: "parent", words: "How is my daughter doing in all her subjects this year?", expected: "long" },
  { id: 30, who: "principal", words: "Prepare a report on how Class 8 did across every test this term", expected: "long" },
];
