/**
 * The re-check registry (docs/recheck.md, "The registry"):
 * for each thing Rahat arranges, what it stands on, and what happens when
 * that changes. One of three answers:
 *
 * - "ask": whoever owns the arrangement gets one card naming the change and
 *   the step proposed, with Keep beside it. Nothing changes until they
 *   press one. Taking the change back withdraws the cards nobody answered,
 *   and offers back what was called off.
 * - "note": nothing needs doing, but the owner is told.
 * - "recount": Rahat only counts or shows it, and already reads the change
 *   each time, so no card is raised.
 *
 * Each entry names its finder: where "what of mine stands on this change?"
 * is answered from the flow's own records, so nothing keeps a second copy.
 * A flow built later adds its rows here in the pull request that builds it,
 * with its cases in cases.ts (cases.test.ts fails on a row with none), and
 * registry.test.ts holds every "ask" row to the cards it can raise. C1
 * registers the first: a cover on a day the calendar closes, whose cards the
 * database keeps (recheck_cards). C2 adds the rest of what is dated, whose
 * cards are worked out as they are read (lib/recheck/dated-cards.ts), with
 * Keep kept in cleared_items. C3 adds a person's last day: what stands on
 * them after it, told to the admin on their page (staff_leaving_stands()),
 * and what the day ended, given back when it moves later or is cleared.
 * C4 adds who is in a group: whom a meeting invites is read each day, and
 * its organiser is told when a teaching group it invites closes.
 *
 * Pure: no Supabase, no React.
 */

/**
 * What changed: a day of the school calendar, a person's last day (C3), or
 * who is in a group (C4): a teaching group closes, a child moves Section or
 * leaves.
 */
export type RecheckChange = "day" | "person" | "group";

/**
 * The step a card proposes, and the reverse once the change is taken back:
 * a cover's (call_off, put_back), a meeting's (cancel_days), and a test's or
 * an exam week's "Marks due by" (move).
 */
export type RecheckStep = "call_off" | "put_back" | "cancel_days" | "move";

/**
 * Where an "ask" row's cards live: "cards", kept in recheck_cards and worked
 * out by the database (C1); "worked_out", worked out from the flow's own
 * records each time they are read, Keep kept in cleared_items (C2).
 */
export type RecheckRecord = "cards" | "worked_out";

export type RecheckAnswer = "ask" | "note" | "recount";

export type RecheckEntry = {
  /** The arrangement, in a word: "cover". */
  flow: string;
  change: RecheckChange;
  answer: RecheckAnswer;
  /** For "ask": the step proposed while the change holds, and the one offered once it is taken back. */
  steps?: { proposed: RecheckStep; reverse: RecheckStep | null };
  /** For "ask": where its cards live. */
  record?: RecheckRecord;
  /** For "ask" and "note": who is told. */
  owner: string | null;
  /** Where the flow's own records are read for what stands on the change. */
  finder: string;
};

export const RECHECKS: readonly RecheckEntry[] = [
  {
    flow: "cover",
    change: "day",
    answer: "ask",
    steps: { proposed: "call_off", reverse: "put_back" },
    record: "cards",
    owner: "whoever arranges the substitution for the lesson's Section (the Substitution in Charge, or the principal)",
    finder: "recheck_covers(), migration 20261121150000, run when the calendar changes and hourly on Rahat's clock",
  },
  {
    // A day cancelled is kept as a mark for good (meeting_days_off), so a closure taken back offers nothing back.
    flow: "meeting",
    change: "day",
    answer: "ask",
    steps: { proposed: "cancel_days", reverse: null },
    record: "worked_out",
    owner: "the meeting's organiser",
    finder: "meetingCards(), lib/recheck/dated-cards.ts: their own meetings on days still to begin that the calendar closed for the whole school after they set it up",
  },
  {
    flow: "test",
    change: "day",
    answer: "ask",
    steps: { proposed: "move", reverse: null },
    record: "worked_out",
    owner: "the teachers who keep the test's marks (groups_i_mark())",
    finder: "testCards(), lib/recheck/dated-cards.ts: tests not yet held or published on a day the calendar closed for every Class of the group after the test was added",
  },
  {
    // An exam week's "Marks due by". Moving it writes the week again and calls nothing off, so a closure taken back offers nothing back.
    flow: "exam",
    change: "day",
    answer: "ask",
    steps: { proposed: "move", reverse: null },
    record: "worked_out",
    owner: "whoever may set it: the examination in-charge, the principal and the admin (set_exam_marks_due())",
    finder: "examCards(), lib/recheck/dated-cards.ts: exam weeks whose Marks due by is still to come, on a day the calendar closed for every Class of the week after the date was set",
  },
  {
    // A notice is never changed: its sender can withdraw it and send it again, so they are told, not asked.
    flow: "notice",
    change: "day",
    answer: "note",
    owner: "the notice's sender",
    finder: "noticeNotes(), lib/recheck/dated-cards.ts: their notices, not withdrawn, whose deadline is still to come on a day the calendar closed for every Class they reached after they were sent; a note in For your information",
  },
  {
    flow: "covers counted this month",
    change: "day",
    answer: "recount",
    owner: null,
    finder: "coversTaught(), lib/timetable/cover-count.ts: a cover of a lesson the school does not teach that day is not counted",
  },
  {
    flow: "the bell's two school days",
    change: "day",
    answer: "recount",
    owner: null,
    finder: "inSchoolDays(), lib/waiting/items.ts: the window is counted in the school's own days",
  },
  {
    flow: "a member of staff's leave days",
    change: "day",
    answer: "recount",
    owner: null,
    finder: "leave_counted_days(), migration 20261117060000: a leave of a type counted on school days counts only the days school_open_on() finds the school open, read at each count, and a holiday inside one leave too where the school counts those (leave_day_counts(), migration 20261221160000; a type counted on every day does not follow the calendar)",
  },
  {
    flow: "a child's leave in the register",
    change: "day",
    answer: "recount",
    owner: null,
    finder: "the register, app/[school]/sections/[sectionId]/attendance/page.tsx: Approved leave is offered only on a school day for the Class, read from the calendar each time it opens",
  },
  // A person's last day (C3, #921). Each thing moves on by itself the day
  // after it, by the rule that already moves it, so the admin is told, on
  // the person's page once the day is saved, where each goes and who takes it.
  {
    flow: "cover",
    change: "person",
    answer: "note",
    owner: "the school's admin",
    finder: "staff_leaving_stands(), migration 20261123120000: the substitutions they are to take after their last day, each with whoever arranges cover for its Section",
  },
  {
    flow: "meeting",
    change: "person",
    answer: "note",
    owner: "the school's admin",
    finder: "staff_leaving_stands(), migration 20261123120000: the meetings and classes they organise still to be held after their last day, which are not held after it",
  },
  {
    flow: "leave application",
    change: "person",
    answer: "note",
    owner: "the school's admin",
    finder: "staff_leaving_stands(), migration 20261123120000: the leave applications waiting on them to decide today, listed while their last day is today or still to come, each with who decides it the day after that day (leave_approvers())",
  },
  {
    flow: "request",
    change: "person",
    answer: "note",
    owner: "the school's admin",
    finder: "staff_leaving_stands(), migration 20261123120000: the open requests to them, each with whom Rahat moves it to, and those they handle for a department, which go back to the department",
  },
  {
    flow: "department work",
    change: "person",
    answer: "note",
    owner: "the school's admin",
    finder: "staff_leaving_stands(), migration 20261123120000: the named jobs and headships they hold past their last day, each with who holds it after them",
  },
  {
    // Moving the day later, or clearing it, gives back what the day ended, never what the admin ended herself.
    flow: "what a last day ended",
    change: "person",
    answer: "note",
    owner: "the school's admin",
    finder: "staff_left_back(), migration 20261123120000: the teaching, Class teacher posts, responsibilities and department places their last day ended (staff_leaving_ends), given back up to the new day unless changed since or held by someone else now; the save says what came back",
  },
  // Who is in a group (C4). A child who moves Section is invited by their
  // new Section and groups and no longer by the old, read each day; a group
  // that closes leaves a meeting held for nobody from it, so its organiser
  // is told.
  {
    flow: "meeting",
    change: "group",
    answer: "note",
    owner: "the meeting's organiser",
    finder: "meetingReachNotes(), lib/recheck/reach-notes.ts: their meetings and classes, not cancelled, with a day still to come after a teaching group they invite closed; a note in For your information",
  },
  {
    flow: "whom a meeting invites",
    change: "group",
    answer: "recount",
    owner: null,
    finder: "audience_children(), migration 20261029180000: a meeting's invitations name a group and are read each day, so a child who moves Section is invited by their new Section and groups and no longer by the old, and one who leaves the school leaves the groups the admin ticked them into on their last day (left_child_leaves_groups(), migration 20261124003000), or a group's closing day when it closes first, a whole Section's own group included (teaching_groups_closed_ends_memberships(), migration 20261124200000)",
  },
];

/** The registered entry for a flow and a change, if any. */
export function recheckFor(flow: string, change: RecheckChange): RecheckEntry | null {
  return RECHECKS.find((r) => r.flow === flow && r.change === change) ?? null;
}
