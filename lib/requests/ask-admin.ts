/**
 * "Ask the admin" (requests, capability 3, R9; docs/communication.md,
 * section 3, "The office and the admin": "I don't teach 7-C Maths any
 * more"; "Mrs Kapoor is Class teacher of 8-B from 1 November"; "add Mr Y",
 * from a teacher or the principal to the admin, ending in the set-up card).
 *
 * "Your responsibilities" on the staff home page lists what the person holds
 * today so they can ask the admin to put right anything missing (the build
 * plan, decision 15). Its "Ask the admin" opens New message to the school's
 * admin as something to do (?setup=1). On the admin's side of a colleague's
 * conversation, Rahat offers the School set-up pages where the change is
 * made, and the Rahat bar, which shows the change as a card to approve.
 *
 * Pure: no Supabase, no React.
 */

export const ASK_ADMIN_WORDS = {
  /** On the home page, for everyone but the admin. */
  home: { before: "Something missing or wrong? ", link: "Ask admin", after: ". The admin updates it in School set-up." },
  compose: {
    heading: "Ask the admin about your responsibilities",
    intro:
      "Say what is missing or wrong, for example \"I don't teach 7-C Maths any more\" or \"I'm Class teacher of 8-B from 1 November\". The admin changes it in School set-up, and your home page shows it from then on.",
    back: "Home",
    title: "My responsibilities",
    toLegend: "Which admin?",
    toHint: "Whoever keeps your school's set-up in Rahat.",
    none: "Your school has no admin on Rahat yet, so ask the principal or the office instead.",
  },
  /** On the admin's side of a colleague's conversation. */
  conversation: {
    heading: "Making the change",
    lead: "If this is about who holds what, change it in School set-up:",
    staff: "Staff",
    // button-words-allow: a name Harsh gave, kept whole
    teaching: "Who teaches what",
    bar: "Or tell Rahat in the bar what to change; it shows you the change as a card to approve before anything is saved.",
  },
} as const;

/** New message to the admin about the person's responsibilities. */
export function askAdminHref(school: string): string {
  return `/${school}/messages/new?setup=1`;
}

/**
 * Whether the conversation offers the admin the set-up pages: a colleague's
 * open conversation addressed to the admin themselves. One the admin reads
 * because it went to a department (the office's, Finance's) does not: it is
 * not about who holds what (#935).
 */
export function offersSetup(
  r: { side: "asker" | "recipient"; askerKind: string; state: string; recipient: { kind: string; staffId: string | null } | null },
  isAdmin: boolean,
  staffId: string,
): boolean {
  return (
    isAdmin &&
    r.side === "recipient" &&
    r.askerKind === "staff" &&
    r.state === "open" &&
    r.recipient?.kind === "staff" &&
    r.recipient.staffId === staffId
  );
}
