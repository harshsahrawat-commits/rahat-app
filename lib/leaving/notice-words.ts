/**
 * The words of "Give notice" on My details and of its server actions
 * (app/[school]/me/GiveNotice.tsx, app/actions/leaving-notice.ts;
 * docs/leaving-plan.md, Part 1). Kept apart from both so the client and the
 * server share one wording.
 */

/** The longest note a member of staff may add, as give_leaving_notice() keeps it. */
export const NOTICE_NOTE_MAX = 500;

export const GIVE_NOTICE_WORDS = {
  heading: "Leaving the school",
  intro: (days: number) =>
    days > 0
      ? `When you decide to leave, give notice here with your last day. The admin confirms it and saves the day. The school asks for ${days} ${days === 1 ? "day's" : "days'"} notice.`
      : "When you decide to leave, give notice here with your last day. The admin confirms it and saves the day.",
  give: "Give notice",
  lastDay: "Your last day",
  note: "A note for the admin",
  noteHint: "Optional. Why you are leaving, or anything the admin should know.",
  optional: "Optional",
  sure: "The admin is told at once. You can take it back until the admin confirms it.",
  send: "Give notice",
  sending: "Giving notice…",
  cancel: "Cancel",
  given: (day: string) => `You gave notice. Your last day: ${day}.`,
  givenOn: (day: string) => `Given on ${day}. It waits for the admin to confirm it.`,
  yourNote: (note: string) => `Your note: ${note}`,
  takeBack: "Take back",
  takeBackSure: "Take back your notice? The admin will no longer be asked to confirm it.",
  takeBackYes: "Yes, take it back",
  takingBack: "Taking it back…",
  keep: "Keep it",
  takenBack: "Your notice is taken back.",
  saved: (day: string) => `Your last day is saved: ${day}. The admin changes it if it needs to move.`,
  errors: {
    day: "Choose a last day from today on, and not before the day you joined.",
    note: `Keep the note to ${NOTICE_NOTE_MAX} characters.`,
    daySaved: "Your last day is already saved. Ask the admin to change it.",
    open: "Your notice is already with the admin.",
    settled: "The admin has already saved your last day. Ask the admin to change it.",
    notStaff: "Only someone on the school's staff gives notice here.",
    signIn: "Sign in again to give notice.",
    tryAgain: "Rahat couldn't save that. Try again.",
  },
} as const;

/** The admin's Confirm on a notice of leaving, when it cannot save. */
export const CONFIRM_WORDS = {
  gone: "This notice was taken back or has changed since the page opened. Reload the page to see it as it is now.",
  notAdmin: "Only the admin confirms a notice.",
} as const;
