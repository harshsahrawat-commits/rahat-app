/**
 * The words of an application's page and the office's decisions
 * (docs/admissions.md, step 7), in the school's own words for Class
 * (lib/terms.ts).
 */

import type { Relation } from "@/lib/admissions/application";
import type { DocumentKind } from "@/lib/admissions/documents";
import type { Terms } from "@/lib/terms";

export function applicationCopy(t: Terms) {
  return {
    back: "← Applications",
    received: (when: string) => `Received ${when}`,
    appliedFor: (klass: string, session: string) => `${klass}, ${session}`,
    waitingListEntry: "Joined the waiting list from the form",
    duplicate: {
      title: "Possible duplicate",
      body: "Other applications have the same name and date of birth:",
    },
    ageOutside: (age: string) => `Outside the ${t.Class}'s age rule: ${age} on the day it is counted. The form warned the family.`,
    sections: {
      child: "The child",
      family: "Parents or guardian",
      home: "Home",
      schooling: "Schooling so far",
      classX: `${t.Class} X`,
      transfer: "Parent's transfer",
      ids: "Identity numbers",
      documents: "Documents",
      history: "History",
      decide: "Decide",
      test: "Admission test",
    },
    fields: {
      name: "Name",
      dateOfBirth: "Date of birth",
      age: "Age on the counting day",
      gender: "Gender",
      relation: "Relation to the child",
      phone: "Mobile",
      email: "Email",
      address: "Address",
      locality: "Locality",
      pincode: "Pincode",
      firstTime: "First school",
      previousSchool: "Current or last school",
      board: "Board",
      previousClass: `Last ${t.Class}`,
      previousResult: "Last result",
      tc: "Transfer Certificate",
      latestRecord: "Latest results",
      classXBoard: "Board",
      classXRollNo: "Roll number",
      classXMarks: "Marks",
      stream: "Stream wanted",
      transferReason: "The transfer",
      apaar: "APAAR ID",
      pen: "PEN",
      aadhaar: "Aadhaar",
    },
    genders: { girl: "Girl", boy: "Boy", transgender: "Transgender" } as Record<string, string>,
    relations: { father: "Father", mother: "Mother", guardian: "Guardian" } satisfies Record<Relation, string>,
    mainContact: "Main contact",
    signIn: "Sign-in email",
    firstTimeYes: "Yes, first time in school",
    firstTimeNo: "No",
    tc: { issued: "Issued", later: "Will come later" } as Record<string, string>,
    notGiven: "Not given",
    declinedByParent: "The parent chose not to give it",
    documents: {
      kinds: {
        photo: "Child's photo",
        birth_certificate: "Birth certificate",
        report_card: "Report card",
        transfer_certificate: "Transfer Certificate",
      } satisfies Record<DocumentKind, string>,
      page: (n: number) => `page ${n}`,
      open: "Open",
      openLabel: (what: string) => `Open ${what}`,
      none: "No documents arrived. The family may bring them to the school.",
      linkNote: "Each link works for ten minutes; reload the page for new ones.",
      couldntOpen: "Couldn't make a link just now; reload the page.",
      size: (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`),
    },
    history: {
      received: "Received from the QR form",
      by: (name: string) => `by ${name}`,
      formerStaff: "by a former member of staff",
      testResult: (result: string | null) => (result ? `Test result: ${result}` : "Test result cleared"),
      note: (note: string) => `Note: ${note}`,
    },
    decide: {
      adminNote: "The office decides on applications; as the admin you can see them.",
      accepted: "This child has been admitted.",
      openRecord: "Open the child's record",
      accept: "Accept and admit…",
      actions: {
        under_review: "Mark under review",
        waiting_list: "Move to the waiting list",
        offered: "Offer a seat…",
        declined: "Decline…",
        withdrawn: "Mark withdrawn…",
      },
      reopen: "Reopen",
      backToWaitingList: "Back to the waiting list",
      decline: {
        hint: "The family gets a plain email saying the school can't offer a place, with your note if you write one.",
        reason: "A note for the family",
        optional: "Optional",
        send: "Decline and email the family",
      },
      offer: {
        hint: "The family gets an email that a seat has opened, asking them to contact the office with their reference. You admit the child when they do.",
        send: "Offer the seat and email the family",
      },
      withdraw: {
        hint: "When the family has told you they no longer want a place. No email is sent.",
        send: "Mark withdrawn",
      },
      cancel: "Cancel",
      done: {
        emailed: (to: string) => `Done. Email sent to ${to}.`,
        notEmailed: "Done, but the email couldn't be sent: tell the family yourself.",
        saved: "Done.",
      },
    },
    test: {
      label: "Admission test result",
      hint: "Such as 62/100. Leave it empty to clear it.",
      save: "Save",
      saved: "Saved.",
      none: "Not recorded",
    },
    errors: {
      notAllowed: "Only staff who admit children decide on applications.",
      moved: "Someone changed this application a moment ago. Reload the page to see it.",
      invalid: "That step isn't open for this application now. Reload the page.",
      gone: "This application is no longer here. Go back to Applications.",
      noTest: `Only ${t.Classes} IX and XI have an admission test.`,
      noteTooLong: "Keep the note to 500 characters.",
      resultTooLong: "Keep the result to 200 characters.",
      tryAgain: "Couldn't reach Rahat just now. Try again in a moment.",
      signIn: "Your sign-in has ended. Sign in again.",
      couldntSave: "Couldn't save. Try again in a moment.",
    },
  };
}

export type ApplicationCopy = ReturnType<typeof applicationCopy>;
