/**
 * The words of the "Parent's sign-in" part of a child's record
 * (docs/admissions.md, step 9a): who signs in to Rahat for the child, and the
 * office correcting the email, giving the sign-in to the other parent, or
 * taking it away. Kept apart from the component so a test can read them.
 */

const RELATIONS: Record<string, string> = { father: "Father", mother: "Mother", guardian: "Guardian" };

/** A relation as the record holds it, in words: Father, Mother, Guardian, or the guardian's own word. */
export function relationWord(relation: string | null): string {
  if (!relation) return "Parent";
  return RELATIONS[relation] ?? relation.charAt(0).toUpperCase() + relation.slice(1);
}

/** "Aarav", "Aarav and Diya", "Aarav, Diya and Kabir". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export const SIGN_IN_COPY = {
  heading: "Parent's sign-in",
  intro: (child: string) => `One parent signs in to Rahat for ${child}, and sees ${child} only after confirming that ${child} is their child.`,
  nobody: (child: string) => `No parent signs in to Rahat for ${child} yet.`,
  noParents: "No parents are recorded for this child, so there is no one to give a sign-in to.",
  signsIn: (email: string | null) => (email ? `Signs in to Rahat with ${email}.` : "Signs in to Rahat."),
  doesNotSignIn: "Doesn't sign in to Rahat.",
  mainContact: "main contact",
  pending: (child: string) => `Hasn't confirmed that ${child} is their child yet.`,
  confirmed: (child: string, when: string) => `Confirmed ${child} on ${when}.`,
  denied: (child: string, when: string) => `Said on ${when} that ${child} isn't their child. Check the email with the family.`,
  adminNote: "The office gives and changes parents' sign-ins; as the admin you can see them.",
  arrivedFailed: "Rahat couldn't give the sign-in when the child was admitted. Give it below.",
  actions: {
    change: "Change the email",
    give: (name: string) => `Give ${name} the sign-in`,
    giveInstead: (name: string) => `Give it to ${name} instead`,
    take: "Take the sign-in away",
    cancel: "Cancel",
  },
  form: {
    email: (name: string) => `The email ${name} signs in with`,
    emailHint: "Rahat sends it a welcome email saying how to sign in. There is no link in it.",
    saveChange: "Save and send the welcome email",
    saveGive: "Give the sign-in and send the welcome email",
    saveTake: "Take it away",
    saving: "Saving…",
  },
  notes: {
    change: (child: string, others: string) =>
      `The old address then no longer sees ${child}${others ? ` or ${others}` : ""}. The new one confirms ${child} first.`,
    moveFrom: (holders: string, child: string, others: string) =>
      `${holders} then no longer signs in for ${child}${others ? ` or ${others}` : ""}.`,
    alsoCovers: (name: string, others: string) => `The sign-in also covers ${others}, once ${name} confirms them.`,
    take: (name: string, child: string, others: string) =>
      `${name} then no longer signs in for ${child}${others ? ` or ${others}` : ""}. Their name, phone and email stay on the record.`,
  },
  done: {
    taken: (name: string) => `Done. ${name} no longer signs in to Rahat.`,
    moved: (names: string) => `${names} no longer signs in.`,
  },
};

/**
 * The words of "Leaving the school" on a child's record (the documents'
 * signing tail, S3): the office records the last day and the reason, and
 * then the transfer certificate is made from the school's own format.
 */
export const LEAVING_COPY = {
  heading: "Leaving the school",
  intro: (child: string) =>
    `When ${child} leaves, record the last day and why. ${child}'s place ends that day; nothing is deleted, and the family still sees ${child} on Rahat.`,
  record: "Record leaving",
  lastDay: "Last day at school",
  reason: "Reason for leaving",
  reasonHint: "As the transfer certificate should say it, for example \"Family moving to Pune\".",
  sure: (child: string) => `This ends ${child}'s place and admission on that day. It can't be undone from this page.`,
  recordYes: "Record it",
  recording: "Recording…",
  cancel: "Cancel",
  left: (child: string, day: string) => `${child} left the school on ${day}.`,
  leftReason: (reason: string) => `Reason: ${reason}`,
  recorded: "Recorded. Make the transfer certificate below when you are ready.",
  tc: {
    heading: "Transfer certificate",
    intro: (child: string) =>
      `Rahat fills in the school's transfer certificate from ${child}'s record, as a new document in your Workspace. Check it there; the principal then sends it for signing, and the Class teacher, the person who checked it and the principal sign it in Rahat.`,
    which: "Which of the school's certificates",
    term: "Attendance for",
    make: "Make the transfer certificate",
    makeNamed: (name: string) => `Make "${name}"`,
    making: "Making…",
    none: "The school hasn't shown Rahat its transfer certificate yet. The admin adds it under School set-up, Documents; then it can be made here.",
    noTerms: "This certificate names a term's attendance, and the school has no terms set yet.",
  },
  errors: {
    day: "Choose the last day at school.",
    ahead: "That day is more than two months away. Record leaving nearer the time.",
    reason: "Write why the child is leaving, in up to 200 characters.",
    notAdmitted: "This child's leaving is already recorded.",
    tooEarly: "That day is before the child's place or admission began. Choose a later day.",
    placeAfter: "The child has a place in a Section starting after that day. Choose a later day, or ask the admin about that place.",
    notAllowed: "Only whoever admits children (the office) records a child leaving.",
    signIn: "Your sign-in has ended. Sign in again, then try once more.",
    tryAgain: "Rahat couldn't record it just now. Try again in a moment.",
  },
};
