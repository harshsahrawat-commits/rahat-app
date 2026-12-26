/**
 * The words of the Medical room page (Harsh, 22 December 2026: the page's name
 * is his), kept here so the wording checks and the tests read them. The words
 * of a visit itself are lib/medical-room/visits.ts's.
 */

export const MEDICAL_ROOM_COPY = {
  title: "Medical room",
  intro: "Write each child's visit here. The family and the Class teacher are told at once.",
  introReads: "Each child's visit, as the medical room writes it.",
  find: {
    label: "Child",
    placeholder: "Name or admission number",
    button: "Find",
    none: (q: string) => `No child matches “${q}”.`,
    more: "Showing the first 50. Type more of the name.",
    pick: (name: string) => `Write a visit for ${name}`,
  },
  picked: {
    other: "Change",
    record: "Open record",
    left: "A visit can be written only while the child is at the school.",
    /** The child is at the school, but the admin has taken his health away from this person. */
    notYours: "You can't write a visit for this child. The admin can change that in School set-up.",
    already: (name: string, time: string) => `${name} has been in the medical room since ${time}. Finish that visit first.`,
  },
  form: {
    heading: "New visit",
    reason: "Reason",
    details: "Details",
    detailsHint: "What happened, if it helps the family or the next nurse.",
    detailsNeeded: "Write what the child came for.",
    given: "Given",
    givenHint: "Medicine and how much, first aid or rest. Leave empty if nothing.",
    cameAt: "Came at",
    cameAtHint: "If empty, the time now.",
    ending: "Now",
    here: "Still here",
    backToClass: "Back to class",
    sentHome: "Sent home",
    leftAt: "Left at",
    leftNow: "If empty, the time now.",
    leftUnknown: "Leave empty if you don't know.",
    tell: "Tell family",
    tellHint: "Untick if the child asks to keep this visit private. If the child is sent home, the family is told that, without the reason.",
    /** In place of the tick, where the school allows this child no private visit (Harsh, 22 December 2026). */
    tellAlways: "This child's family is told of every visit.",
    phone: "Sending the child home? Phone the family as well.",
    save: "Save visit",
    saving: "Saving…",
    /** Seen for longer than a moment only when another child's half-written form keeps the page open. */
    saved: "Saved. The lists show it once this page is loaded again.",
  },
  here: {
    heading: "Not finished",
    none: "Nobody is in the medical room.",
    since: (time: string) => `Since ${time}`,
    finish: "Finish",
    cancel: "Cancel",
    more: "Also given",
    /** On Finish, which may be of an earlier day: never "Now". */
    ending: "Ended",
  },
  day: {
    heading: (day: string) => `Visits on ${day}`,
    today: "Visits today",
    label: "Day",
    show: "Show",
    earlier: "Earlier",
    later: "Later",
    columns: { time: "Came", child: "Child", reason: "Reason", given: "Given", ending: "How it ended", by: "Written by" },
  },
  wrong: {
    label: "Wrong entry",
    aria: (child: string, time: string) => `Wrong entry: ${child}, ${time}`,
    question: (child: string, time: string) =>
      `Mark ${child}'s visit at ${time} as a wrong entry? It stays on the list with your name, and a family that was told reads that it was a mistake. This can't be undone.`,
    confirm: "Wrong entry",
    cancel: "Cancel",
  },
  errors: {
    notAllowed: "Only the medical room writes a child's visit.",
    child: "A visit can be written only while the child is at the school. For an older visit, add a dated note on the child's page.",
    reason: "Choose why the child came.",
    details: "Write what the child came for, up to 500 letters.",
    given: "Write what was given, up to 500 letters.",
    cameAt: "The time the child came must be today and not later than now.",
    ending: "Choose Back to class or Sent home.",
    leftAt: "The time the child left must be after they came, on the same day and not later than now.",
    tellFamily: "This child's family is told of every visit. Tick Tell family, then save.",
    open: "This child is already in the medical room. Finish that visit first.",
    /** The same refusal, to a nurse who can't read the visit in the way: a colleague kept it from her child's family, and she is his parent. */
    stillHere: "Couldn't save this visit as Still here. Choose Back to class or Sent home, or ask a colleague in the medical room to write it.",
    finished: "This visit is already finished. Reload the page to see it.",
    wrong: "This visit is already marked as a wrong entry.",
    halfTime: "Finish typing the time, with am or pm, or clear it.",
    saved: "This visit was already saved, before your last change. Reload the page to see it.",
    tryAgain: "Couldn't save right now. Try again in a moment.",
    signIn: "Sign in again.",
  },
} as const;
