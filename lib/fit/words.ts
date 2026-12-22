/**
 * The words of Fit my school (docs/fit-my-school.md; decision cards D-0010 to
 * D-0012; the owner, 8 December 2026): the admin's own page, from its row in
 * the side menu beside School set-up, where she asks Rahat for a change to
 * her school in her own words and sees where each request stands.
 *
 * The buttons are the owner's (8 December 2026, one or two plain words):
 * Send, Approve, Not now, Answer, Withdraw. The states are the plan's (Sent,
 * Question, Ready, Done, Not now, Planned, Not possible), with Withdrawn for
 * one she took back.
 */

export const FIT_MAX = 2000;

/** Where a request stands, as the database keeps it (fit_requests.state). */
export const FIT_STATES = ["sent", "to_prepare", "question", "ready", "done", "not_now", "planned", "not_possible", "withdrawn"] as const;
export type FitState = (typeof FIT_STATES)[number];

/** The three rules that protect people at every school (the plan, section 6), as the database names them. */
export const FIT_RULES = ["unpublished_marks", "child_details", "private_items"] as const;
export type FitRule = (typeof FIT_RULES)[number];

export const FIT_WORDS = {
  /** The side menu's row and the page's heading (the owner's name for it, 8 December 2026). */
  heading: "Fit my school",
  intro:
    "Ask Rahat to change how it works for your school, in your own words. Rahat shows you how it understood you, and nothing changes until you press Approve. What Rahat can't do yet goes to the Rahat team, who answer by the next morning.",
  label: "Your request",
  hint: "Who it is about, what should change, and from when. Up to 2,000 characters.",
  send: "Send",
  sending: "Sending…",
  reading: "Rahat is reading your request…",
  listTitle: "Your requests",
  listNone: "Nothing yet.",
  sentOn: (day: string) => `Sent on ${day}`,
  /** The state each request shows, the plan's words. */
  states: {
    sent: "Sent",
    question: "Question",
    ready: "Ready",
    done: "Done",
    not_now: "Not now",
    planned: "Planned",
    not_possible: "Not possible",
    withdrawn: "Withdrawn",
  },
  /** The line under a request that is still with the Rahat team. */
  dueBy: (when: string) => `With the Rahat team. You'll have an answer by ${when}.`,
  /** Once that time has passed with no answer, no promise that is already broken. */
  late: "With the Rahat team. Your answer is taking longer than usual.",
  /** While Rahat reads a request again with the Rahat team's words, when she opens the page. */
  preparing: "Rahat is preparing the Rahat team's answer…",
  /** Above Rahat's words on how it understood her, on any request that reached Ready or Not possible. */
  understood: "How Rahat understood it",
  /** Under a card still waiting for her, which already says that nothing changes until she presses Approve. */
  readyNote: "Not now leaves everything as it is.",
  notNowNote: "Nothing changed. Write it again if Rahat understood it wrongly.",
  /** The one line each protective rule says, with what is allowed instead (the plan, section 6). */
  rules: {
    unpublished_marks:
      "Marks stay with their teacher until the teacher publishes them, at every school. Rahat can let someone see marks once they are published.",
    child_details:
      "Only a child's family changes the child's details, and only the family and the medical room record health, at every school. Rahat can put someone in the Medical department, or let them see health notes without changing them.",
    private_items:
      "Diaries, one-to-one messages, chats with Rahat and Workspace documents nobody shared stay private, at every school. Nothing can be opened to someone else.",
  } satisfies Record<FitRule, string>,
  /** The card's decline button on this page (the owner, 8 December 2026). */
  notNow: "Not now",
  teamSaid: "The Rahat team",
  youSaid: "You",
  answerLabel: "Your answer",
  answer: "Answer",
  answering: "Sending…",
  withdraw: "Withdraw",
  withdrawing: "Withdrawing…",
  errors: {
    empty: "Write something first.",
    tooLong: "That is longer than 2,000 characters. Shorten it, or send it in two parts.",
    tooMany: "You have sent 20 today. Send the rest tomorrow.",
    notAdmin: "Only the school's admin asks Rahat to fit the school.",
    notOpen: "This request has moved on. Read the page again to see where it stands.",
    failed: "Couldn't send it just now. Try again.",
  },
} as const;
