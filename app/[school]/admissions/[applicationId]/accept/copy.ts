/**
 * The words of accepting an application (docs/admissions.md, step 8), in the
 * school's own words for Class and Section (lib/terms.ts). The admission's
 * fields and their refusals are the "Admit a child" page's own words
 * (../../../students/admit/copy.ts), so the two pages read the same.
 */

import { admitCopy, type Relation } from "@/app/[school]/students/admit/copy";
import type { Matched } from "@/lib/admissions/known-parents";
import type { Terms } from "@/lib/terms";

export function acceptCopy(t: Terms) {
  const admit = admitCopy(t);
  return {
    back: (name: string) => `← ${name}'s application`,
    title: (name: string) => `Accept ${name}`,
    intro: `Rahat admits the child into the ${t.Class} you choose, places them in a ${t.Section}, records the family from the application and marks the application accepted, all in one step.`,
    signInNote: (name: string, email: string) =>
      `${name} then gets a Rahat sign-in for ${email}, as the family chose on the form, and an email saying how to sign in.`,
    signInJoins: (name: string) => `${name} already signs in to Rahat, so this child is added to that sign-in, and they get an email saying so.`,
    child: {
      heading: "The child",
      name: "Name on the school's record",
      nameHint: "As the family wrote it on the form. Correct it to match the birth certificate if it differs.",
      dateOfBirth: "Date of birth",
      appliedFor: (klass: string, session: string) => `Applied for ${klass}, ${session}.`,
    },
    admission: {
      ...admit.admission,
      sectionHint: `Rahat suggests the ${t.Section} with the most free seats, in the session the application is for.`,
      noSections: (session: string) =>
        `This ${t.Class} has no ${t.Sections} in ${session} yet. The child is admitted into the ${t.Class} and placed later.`,
    },
    family: {
      heading: "Family",
      intro: "From the application. Each person goes on the child's record; the main contact is the one the school calls first.",
      relations: admit.family.people satisfies Record<Relation, string>,
      phone: "Mobile",
      email: "Email",
      mainContact: "Main contact",
      signIn: "Sign-in email",
      known: (name: string, by: Matched) =>
        `${name} is already on the school's records, with the same ${by === "both" ? "email and mobile" : by === "email" ? "email" : "mobile"}.`,
      parentOf: (relation: string | null, child: string, place: string | null) =>
        `${relation ? `${relation[0]!.toUpperCase()}${relation.slice(1)} of ` : "Parent of "}${child}${place ? ` (${place})` : ""}`,
      link: "Use the record the school already has, so this parent isn't recorded twice",
    },
    optional: admit.optional,
    save: "Accept and admit",
    saving: "Admitting…",
    same: {
      ...admit.same,
      different: "This is a different child: accept",
    },
    notOpen: {
      accepted: (name: string) => `${name} has been admitted from this application.`,
      openRecord: "Open the child's record",
      reopen: (status: string) => `This application is ${status.toLowerCase()}. To accept it, reopen it on its page first.`,
      back: "Back to the application",
    },
    errors: {
      ...admit.errors,
      fullName: "Enter the child's name.",
      moved: "Someone changed this application a moment ago. Go back to it and reload.",
      invalid: "This application can't be accepted now. Go back to it and reload.",
      session: `That ${t.Section} is in another session than the application. Choose one of its session's ${t.Sections}.`,
      links: "The family's records have changed. Reload the page.",
      gone: "This application is no longer here. Go back to Applications.",
      notAllowed: "Only staff who admit children can accept an application.",
    },
  };
}

export type AcceptCopy = ReturnType<typeof acceptCopy>;
