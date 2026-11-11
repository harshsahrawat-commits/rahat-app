/**
 * Conversations on a record's page (requests, capability 3, R6;
 * docs/communication.md, section 3, "Conversations on a record's page": the
 * thread shows in the Rahat bar and on the record's page, the child, the
 * register day or the application). The words the three pages say, and the rule for when each
 * part shows, kept pure so a test reads them without a database or a browser.
 *
 * THE CHILD'S PAGE lists the person's own conversations about the child, as
 * asker or recipient, and the office's for its clerks (row-level security;
 * the two sides only, decision 9), with "Write about Aarav" for whoever may
 * write about the child: the staff the details rule reaches for the child
 * (pupils.details), which is what send_request() checks before it sends to a
 * colleague or the office about a child. The part is left out for anyone with
 * neither, so it never says "none" to someone who could not write.
 *
 * THE REGISTER DAY lists the person's conversations about that Section's
 * register on that day (a cover request, R8) or about one of its children on
 * that day (a parent's "he was present on the 3rd", R7), and only when there
 * is one: the register stays the page's work.
 *
 * THE APPLICATION shows its family's questions about their points and the
 * office's answers (admissions step 18), the application's own conversation
 * with the school, with the answer box for whoever admits children, so the
 * office answers where it checks the claims.
 *
 * Pure: no Supabase, no React.
 */

export const ON_RECORD_WORDS = {
  child: {
    heading: "Conversations",
    intro: (first: string) => `Your conversations about ${first} with colleagues, the office or the family. Only the two sides of each conversation see it.`,
    none: (first: string) => `You have no conversations about ${first} yet.`,
    write: (first: string) => `Write about ${first}`,
  },
  day: {
    heading: "Conversations about this day",
    intro: (section: string, day: string) => `Your conversations about ${section}'s register on ${day}, or about one of its children that day.`,
  },
  application: {
    heading: "Questions from the family",
    intro: "Asked from the application's own page in the days after each list. Each answer is emailed to the family as it is written.",
    none: "The family hasn't asked anything.",
    all: "All questions from parents",
  },
} as const;

/** Whether the child's page shows its conversations: the person has one about the child, or may write about the child. */
export function showsChildConversations(count: number, mayWrite: boolean): boolean {
  return count > 0 || mayWrite;
}

/** Whether the register shows the day's conversations: only when there is one. */
export function showsDayConversations(count: number): boolean {
  return count > 0;
}
