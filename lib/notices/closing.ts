/**
 * Closing a family's overdue deadline item (should-have a46;
 * docs/communication.md, decision 11 and "A family's deadline item").
 *
 * A notice to parents that asks something by a day, such as a trip consent,
 * never expires by itself: after its deadline it shows Overdue to every
 * family that has not done it "until done or closed by the sender" (decision
 * 11, 25 October 2026). Once the deadline has passed, its sender's page
 * offers Close: the families still waiting are no longer asked (it leaves
 * their "Waiting for you" and the Class teacher's list), nobody can answer it
 * any more, and it is reminded no more; its words and the answers already in
 * stay, unlike Withdraw. The database holds who may, and when
 * (notice_may_close() and close_notice(), migration 20261223050000): its
 * sender, or once their last day has passed the admin.
 *
 * Pure: no Supabase, no React.
 */

const families = (n: number) => (n === 1 ? "family who hasn't" : `${n} families who haven't`);

export const CLOSE_WORDS = {
  button: "Close",
  /** The line under Close, on the sender's page. */
  hint: "The deadline has passed. Close it to stop asking the families who haven't done it; its words and the answers already in stay.",
  ask: (left: number) =>
    `Close it now? The ${families(left)} done it will no longer see it in "Waiting for you", and nobody can answer it any more. Its words and the answers already in stay.`,
  confirm: "Close it",
  closing: "Closing…",
  keep: "Not now",
  /** The sender's page, once closed. */
  closedByYou: (day: string) => `You closed it on ${day}. The families who hadn't done it are no longer asked.`,
  closed: (name: string, day: string) => `Closed by ${name} on ${day}. The families who hadn't done it are no longer asked.`,
  /** The family's page, once closed. */
  family: (name: string, day: string) => `Closed by ${name} on ${day}. It no longer needs anything from you.`,
  errors: {
    notYours: "Only the person who sent this notice can close it.",
    withdrawn: "This notice was withdrawn, so there's nothing to close.",
    already: "This notice is already closed.",
    noDeadline: "Only a notice asking families for something by a day can be closed.",
    notOverdue: "A notice can be closed once its deadline has passed.",
    couldnt: "Rahat couldn't close the notice. Please try again.",
    /** A family that tries to answer a notice closed meanwhile. */
    familyClosed: "This notice was closed, so it no longer takes answers.",
  },
} as const;

/** The database's refusals (close_notice()'s hints), in the page's words. */
export const CLOSE_REFUSALS: Readonly<Record<string, string>> = {
  notice_not_yours: CLOSE_WORDS.errors.notYours,
  notice_withdrawn: CLOSE_WORDS.errors.withdrawn,
  notice_closed: CLOSE_WORDS.errors.already,
  notice_no_deadline: CLOSE_WORDS.errors.noDeadline,
  notice_not_overdue: CLOSE_WORDS.errors.notOverdue,
};

/**
 * Whether the sender's page offers Close: the database says this person may
 * close it today (notice_may_close()), and at least one family it may name
 * has not done it, since a notice everyone has done needs no closing.
 */
export const offersClose = (mayClose: boolean, waitingFamilies: number) => mayClose && waitingFamilies > 0;
