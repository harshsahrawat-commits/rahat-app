/**
 * Every word the parent surface says.
 *
 * Collected in one object for one reason: it is the only way voice becomes
 * checkable. `parent-view.test.ts` walks this object and fails on an
 * exclamation mark or an emoji — both on the brand no-list — which a review
 * pass over eight components would eventually miss.
 *
 * Two strings are quoted verbatim from the rulings and are asserted word for
 * word in that test: the empty state, and what a denial costs. They are not
 * paraphrasable.
 *
 * WHAT IS DELIBERATELY NOT HERE: anything the five /api/parent/* endpoints
 * already say. A refusal, a rate limit and a couldn't-load are written once, on
 * the route, and travel to the parent unrewritten — a second copy here would be
 * free to drift from the one that actually ships.
 *
 * Values are plain strings, never functions, so the walk can reach all of them.
 * A sentence that needs a school's name is split at the seam and joined in JSX.
 */
export const PARENT_COPY = {
  /** The wordmark, as the brand renders it in-product: text, Newsreader. */
  wordmark: "Rahat",
  signOut: "Sign out",

  loading: "One moment.",

  failed: {
    heading: "Couldn't load",
    retry: "Try again",
  },

  empty: {
    heading: "Nothing linked yet",
    body: "This sign-in isn't linked to a child yet. Ask your school's office.",
  },

  /** Stage 1 — the school. Rendered as "<invited> <school name>." */
  school: {
    invited: "You've been invited as a parent at",
    question: "Is this your child's school?",
    yes: "That's the school",
    no: "This isn't right",
  },

  /** Stage 2 — the children. Name and class only; never a date of birth. */
  children: {
    heading: "Confirm your children",
    body: "The school linked these children to your email address. Confirm each one that belongs to your family.",
    confirm: "This is my child",
    saving: "Saving…",
    no: "These aren't my children",
  },

  /** The one dialog. A no at either stage arrives here first. */
  dialog: {
    heading: "Tell the school this isn't your family?",
    body: "This tells the school the invitation reached the wrong address. You won't see anything about this family.",
    confirm: "Yes, tell the school",
    cancel: "Go back",
  },

  family: {
    heading: "Your children",
    back: "All children",
    correction:
      "Something wrong here? Your school can fix it — corrections from this screen come in a later update.",
  },
} as const;
