/**
 * The words of Feedback and ideas (docs/adapting-plan.md, section 5.8; the
 * owner, 28 November 2026): the page every member of staff and every parent
 * opens from the side menu to tell the Rahat team what would make Rahat
 * better, or what is not working, and the Rahat team's list of what a school
 * sent. One place for both sides, so the promise each makes is the same.
 *
 * The page promises only what Rahat does: the Rahat team reads it, nobody at
 * the school does, and the team looks at everything together every two
 * weeks. Hearing back about each piece comes with F3, and these words say
 * nothing of it until then.
 */

export const FEEDBACK_MAX = 4000;

export const FEEDBACK_WORDS = {
  /** The side menu's row and the page's heading (the owner's name for it, 28 November 2026). */
  heading: "Feedback and ideas",
  intro:
    "Tell the Rahat team what would make Rahat better for you, or what isn't working. Only the Rahat team reads what you write: nobody at your school sees it. The team reads everything together every two weeks.",
  /** Before the link to Messages (the owner's answer 3a, 28 November 2026). */
  aboutSchool: "For something about a child, a class or someone at school, write to the school in",
  messages: "Messages",
  label: "Feedback",
  hint: "In your own words, up to 4,000 characters.",
  send: "Send",
  sending: "Sending…",
  thanks: "Thank you. It's with the Rahat team, who read everything together every two weeks.",
  sentTitle: "What you have sent",
  sentNone: "Nothing yet.",
  sentOn: (day: string) => `Sent on ${day}`,
  errors: {
    empty: "Write something first.",
    tooLong: "That is longer than 4,000 characters. Shorten it, or send it in two parts.",
    tooMany: "You have sent 20 today. Send the rest tomorrow.",
    notMember: "Only the school's staff, and the parents of its children, can send feedback here.",
    failed: "Couldn't send it just now. Try again.",
  },
} as const;

/**
 * The picture of the screen that goes with a piece of feedback (Harsh, 22
 * December 2026, option A): shown above Send, so the person looks at it
 * first, with Remove to send only their words and Put back to change their
 * mind. `days` is how long a picture is kept (FEEDBACK_PICTURE_DAYS).
 */
export const FEEDBACK_PICTURE_WORDS = {
  title: "Picture of the page",
  lead: (days: number) =>
    `This is the page you were on when you pressed Feedback. It goes with your words, and it can show children's names. Only the Rahat team and you can open it, and it is erased after ${days} days.`,
  alt: "The page you were on when you pressed Feedback",
  open: "Open picture",
  remove: "Remove",
  removed: "No picture goes with your words.",
  putBack: "Put back",
  keptUntil: (day: string) => `Kept until ${day}`,
  /** The words went and the picture did not: nothing is lost, and the person knows what the team will see. */
  notSent: "Your words are with the Rahat team, but the picture couldn't be sent.",
  errors: {
    signIn: "Sign in again.",
    tooMany: "Too many at once. Wait a moment.",
    notPicture: "That isn't a picture Rahat can send.",
    notThere: "There is no picture here for you to open.",
    failed: "Couldn't open the picture just now. Try again.",
  },
} as const;

/** The Rahat team's list of a school's feedback (app/team/[school]/feedback). */
export const TEAM_FEEDBACK_WORDS = {
  heading: "Feedback and ideas",
  back: "Case file",
  // button-words-allow: the name Harsh gave this page (28 November 2026), kept whole as the side menu says it
  toFeedback: "Feedback and ideas",
  toFeedbackLead: "Read everything this school's staff and parents sent the Rahat team.",
  lead:
    "Everything this school's staff and parents sent the Rahat team, newest first. Nobody at the school reads it, the admin and the principal included. Nothing here goes to the school unless the team proposes it.",
  none: "Nobody at this school has sent anything yet.",
  noSchool: "Rahat has no school at this address.",
  from: (name: string, role: string) => `${name}, ${role}`,
} as const;
