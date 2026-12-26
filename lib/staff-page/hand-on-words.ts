/**
 * The words of "Hand on", the part of an admin account's page on People where
 * the principal, or another admin, hands the account to the next person who
 * looks after it (audit F-029 and F-039; Harsh, 16 December 2026: "leave it
 * up to the principal to assign the next person who takes the responsibility
 * of an admin"). The database decides who may and what passes on
 * (hand_on_admin_account(), migration 20261223150000); these say it.
 *
 * The button and the field labels keep to two words (CLAUDE.md); what the
 * button does, and what does not pass to the next person, is said in the
 * sentences beside it.
 */

export const HAND_ON_WORDS = {
  heading: "Hand on this account",
  lead: (holder: string) =>
    `When ${holder} stops looking after the school's admin account, hand it on here to the next person. The account keeps its work: its files, drafts, notices and the school's settings. What was ${holder}'s own (their diary, chats with Rahat, messages with colleagues and saved signature) stays closed to the next person, whose own pay starts from the hand-over.`,
  name: "Name",
  email: "Email",
  emailHint: "The next person's own address, one that signs in to nothing else in Rahat. Rahat moves the account's sign-in to it.",
  button: "Hand on",
  question: (holder: string, name: string, email: string) =>
    `Hand the admin account on to ${name} (${email})? ${holder} is signed out on every device, their diary and chats with Rahat on this account are erased, their open messages with colleagues are closed, and both addresses get an email.`,
  back: "Back",
  pending: "Handing on…",
  done: (name: string, email: string) => `Handed on to ${name}, who now signs in with ${email}. The account is signed out on every device.`,
  notTold: (who: string) => `Rahat could not email ${who} just now. It tries again every hour for 12 hours; tell them yourself if you can.`,
  refusals: {
    nameRequired: "Type the next person's name.",
    nameTooLong: "A name can be at most 80 characters.",
    emailInvalid: "That doesn't look like an email address.",
    who: "Only the principal or another admin can hand on this account.",
    account: "This is no longer an admin account in use. Reload the page.",
    own: "You look after this account, so the principal or another admin hands it on.",
    shared:
      "This account's sign-in also opens another account in Rahat, so it cannot be handed on here. Write to the Rahat team and they will help.",
    same: "The account already signs in with this address. Type the next person's own address.",
    taken: "This address already signs in to Rahat. Type an address of theirs that signs in to nothing else.",
    signInsUnavailable: "Rahat can't change sign-ins just now. Try again in a moment.",
    tryAgain: "Couldn't hand the account on. Try again in a moment.",
  },
} as const;
