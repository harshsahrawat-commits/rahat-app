/**
 * The words of the office's "Admit a child" page and its action
 * (docs/admissions.md, step 1), in the school's own words for Class and
 * Section (lib/terms.ts). Plain sentences; a refusal says what to do next.
 */

import { FIELD_LIMITS } from "@/lib/text-input";
import type { Terms } from "@/lib/terms";

export type Relation = "father" | "mother" | "guardian";

export function admitCopy(t: Terms) {
  return {
    tabTitle: "Admit a child — Rahat",
    title: "Admit a child",
    intro: `For a child joining without an application: a child allotted a seat by the Directorate of Education, a walk-in, or a child already at the school. Rahat adds the child, their admission and their place in a ${t.Section} together, with the family's contacts.`,
    back: "← Students",
    child: {
      heading: "The child",
      firstName: "First name",
      firstNameHint: "As on the birth certificate. A middle name goes here too.",
      lastName: "Last name",
      lastNameHint: "Leave empty for a child with one name.",
      dateOfBirth: "Birth date",
    },
    admission: {
      heading: "Admission",
      number: "Admission number",
      numberHint: (suggested: string | null) =>
        suggested ? `Rahat suggests the next number in your school's sequence: ${suggested}.` : "The school's admission (SR) number for this child.",
      classLevel: t.Class,
      chooseClass: `Choose a ${t.Class}`,
      section: t.Section,
      sectionHint: `Rahat suggests the ${t.Section} with the most free seats.`,
      notPlaced: `Not placed in a ${t.Section} yet`,
      noSections: `This ${t.Class} has no ${t.Sections} yet. The child is admitted into the ${t.Class} and placed later.`,
      seats: (children: number, capacity: number | null) =>
        capacity === null
          ? children === 1
            ? "1 child"
            : `${children} children`
          : `${children} of ${capacity}`,
      full: (label: string, children: number, capacity: number) =>
        `${label} has ${children} ${children === 1 ? "child" : "children"} and room for ${capacity}. Admitting this child makes it ${children + 1}. You can still go ahead.`,
      rollNo: "Roll number",
      rollNoHint: `Rahat suggests the next roll number in the ${t.Section}.`,
      admittedOn: "Admission date",
      admittedOnHint: `The child's place in the ${t.Section} starts on this day, or on the session's first day if that is later.`,
      sessionGroup: (name: string, current: boolean) => (current ? `${name} (this session)` : name),
    },
    details: {
      gender: "Gender",
      category: "Category",
      later: "Choose later",
      hint: "The family can change this later.",
    },
    family: {
      heading: "Family",
      intro: "Their names are recorded on the child's record. A phone or an email lets the school reach them; the main contact is the one the school calls first. Fill in a guardian only if the child lives with someone other than their parents.",
      people: { father: "Father", mother: "Mother", guardian: "Guardian" } satisfies Record<Relation, string>,
      name: (who: string) => `${who}'s name`,
      phone: (who: string) => `${who}'s phone`,
      phoneHint: "A 10-digit mobile number.",
      email: (who: string) => `${who}'s email`,
      main: "Main contact",
      mainHint: "Whom the school contacts first.",
      noMain: "Choose later",
      signIn: "Rahat sign-in",
      signInHint:
        "This parent gets a Rahat sign-in for their email, and an email saying how to sign in, with no link in it. They see the child only after confirming the child is theirs.",
      noSignIn: "No sign-in for now",
      signInNeedsEmail: "To give a parent a Rahat sign-in, enter their email.",
      signInJoins: (name: string) => `${name} already signs in to Rahat, so this child is added to that sign-in, and they get an email saying so.`,
    },
    optional: "Optional",
    save: "Admit",
    saving: "Admitting…",
    same: {
      title: "This child may already be on the register",
      body: "A child with the same name and date of birth is already in your school. Check before adding them a second time.",
      /**
       * Where the matching child is: "Leaves" up to and including their last
       * day, when they are still at school, and "Left" from the day after
       * (#1038, as the child's page says since #1026). Days are yyyy-mm-dd;
       * today is the server's, so the words never depend on the device.
       */
      place: (label: string | null, lastDay: string | null, today: string, lastDayInWords: string | null) =>
        lastDay
          ? lastDay >= today
            ? `Leaves the school on ${lastDayInWords ?? lastDay}`
            : `Left the school on ${lastDayInWords ?? lastDay}`
          : label
            ? label
            : `Not placed in a ${t.Section}`,
      open: "Open record",
      different: "Admit anyway",
      cancel: "Go back",
    },
    errors: {
      firstName: "Enter the child's first name.",
      nameTooLong: `Keep the child's name to ${FIELD_LIMITS.fullName} characters.`,
      dateOfBirth: "Enter the child's date of birth.",
      dateOfBirthFuture: "The date of birth can't be in the future.",
      admissionNo: "Enter the child's admission number.",
      admissionNoTooLong: `Keep the admission number to ${FIELD_LIMITS.admissionNo} characters.`,
      admissionNoTaken: (name: string) => `That admission number already belongs to ${name}.`,
      admissionNoTakenNoName: "That admission number already belongs to another child in your school.",
      classLevel: `Choose the ${t.Class} the child joins.`,
      gone: `That ${t.Class} or ${t.Section} is no longer in your school. Reload the page.`,
      rollNoTooLong: `Keep the roll number to ${FIELD_LIMITS.rollNo} characters.`,
      admittedOn: "Enter the date of admission.",
      outsideSession: `The date of admission is after that ${t.Section}'s session ends. Choose a ${t.Section} of a later session, or change the date.`,
      personName: (who: string) => `Enter the ${who.toLowerCase()}'s name, or leave their phone and email empty.`,
      personNameTooLong: (who: string) => `Keep the ${who.toLowerCase()}'s name to ${FIELD_LIMITS.fullName} characters.`,
      phone: "Enter a 10-digit mobile number.",
      email: "That email address doesn't look right.",
      main: "The main contact must be someone named above.",
      family: "Check the family's names, phones and emails.",
      notAllowed: "Only staff who admit children can do this.",
      signIn: "Your sign-in has ended. Sign in again.",
      tryAgain: "Couldn't reach Rahat just now. Try again in a moment.",
      signInEmail: (who: string) => `Enter the ${who.toLowerCase()}'s email to give them the Rahat sign-in, or choose no sign-in for now.`,
      knownParents: "Some of this family is already on the school's records. Check them above, then admit again.",
      signInCouldnt: "Couldn't give the sign-in. Give it from the child's record.",
      couldntSave: "Couldn't save. Try again in a moment.",
    },
  };
}
