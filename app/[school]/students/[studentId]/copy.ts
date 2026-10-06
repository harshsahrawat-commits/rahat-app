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
