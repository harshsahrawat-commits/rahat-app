/**
 * The words of an application's page and the office's decisions
 * (docs/admissions.md, step 7), in the school's own words for Class
 * (lib/terms.ts).
 */

import type { Relation } from "@/lib/admissions/application";
import type { DocumentKind } from "@/lib/admissions/documents";
import type { Reason } from "@/lib/admissions/entry-claim-checks";
import type { DetailKey, EntryGroup } from "@/lib/admissions/entry-claims";
import type { Round } from "@/lib/admissions/entry-lists";
import type { Terms } from "@/lib/terms";

/** Each list as a line opens with it. */
const LIST: Record<Round, string> = { first: "First list", second: "Second list", later: "Later list" };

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
      dateOfBirth: "Birth date",
      age: "Age on the counting day",
      gender: "Gender",
      category: "Category",
      relation: "Relation",
      phone: "Mobile",
      email: "Email",
      address: "Address",
      locality: "Locality",
      pincode: "Pincode",
      firstTime: "First school",
      previousSchool: "Last school",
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
        address_proof: "Proof of address",
        alumni_proof: "Proof a parent studied here",
        birth_order_proof: "Proof of first or second child",
        single_parent_proof: "Proof of single parenthood",
        community_proof: "Proof of community",
      } satisfies Record<DocumentKind, string>,
      page: (n: number) => `page ${n}`,
      open: "Open",
      openLabel: (what: string) => `Open ${what}`,
      none: "No documents arrived. The family may bring them to the school.",
      linkNote: "Each link works for ten minutes; reload the page for new ones.",
      couldntOpen: "Couldn't make a link just now; reload the page.",
      size: (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`),
    },
    entry: {
      heading: "Points claimed",
      group: "Applying in",
      groups: {
        general: "General seats",
        sibling: "Seats for brothers and sisters",
        alumni: "Seats for children of former students",
        staff_child: "Seats for children of the school's staff",
      } satisfies Record<EntryGroup, string>,
      claim: "Claim",
      answer: "What the family said",
      points: "Points",
      proof: "Proof",
      typed: (name: string) => `${name}, typed by the family: not in your list, so it has no band yet`,
      typedPlaced: (name: string) => `${name}, typed by the family`,
      fromGender: "From the child's gender",
      groupOnly: "For the group",
      details: { name: "name", section: `${t.Section}`, parent: "parent", year: "left in", post: "post" } satisfies Record<DetailKey, string>,
      proofs: {
        school_records: "Your own records",
        birth_certificate: "Birth certificate",
        fromForm: "The form (the birth certificate is seen at admission)",
        uploaded: (what: string) => `${what}: uploaded`,
        missing: (what: string) => `${what}: not uploaded`,
      },
      total: (n: number, max: number) => `Claimed: ${n} of ${max} points, if every claim is proved.`,
      checked: "Checked",
      checks: {
        toCheck: "To check",
        accepted: "Accepted",
        acceptedByRahat: "Accepted (Rahat's records)",
        placed: (band: string) => `Accepted, placed in ${band}`,
        refused: (reason: string) => `Refused: ${reason}`,
      },
      reasons: {
        no_proof: "no proof",
        unreadable: "the proof can't be read",
        name_mismatch: "the name doesn't match",
        address_mismatch: "the address doesn't match",
        original_mismatch: "the original didn't match the upload",
        not_accepted_document: "not an accepted document",
        not_found: "not found in the school's records",
        outside_bands: "outside every distance band",
        other: "another reason",
      } satisfies Record<Reason, string>,
      checkedSoFar: (n: number, left: number) => `Points so far: ${n}, with ${left === 1 ? "1 claim" : `${left} claims`} still to check.`,
      checkedTotal: (n: number, max: number) => `Points after checking: ${n} of ${max}.`,
      check: "A claim's points count once it is accepted.",
      checkLink: "Check claims",
      lotteryOnly: "This scheme gives no points: the seats are filled by lottery.",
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
      openRecord: "Open record",
      /** Beside the link to a record this application's admission was taken back from, while a parent still signs in there (#906). */
      takenBack: "The record that was taken back still has a parent's sign-in. Open it to take the sign-in away.",
      accept: "Admit…",
      actions: {
        under_review: "Under review",
        waiting_list: "Waiting list",
        offered: "Offer seat…",
        declined: "Decline…",
        withdrawn: "Mark withdrawn…",
      },
      reopen: "Reopen",
      backToWaitingList: "Waiting list",
      decline: {
        hint: "The family gets a plain email saying the school can't offer a place, with your note if you write one.",
        reason: "Family note",
        optional: "Optional",
        send: "Decline & email",
      },
      offer: {
        hint: "The family gets an email that a seat has opened, asking them to contact the office with their reference. You admit the child when they do.",
        send: "Offer & email",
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
    parentSignIn: {
      heading: "Parent's sign-in",
      chosen: (name: string, relation: string, email: string) => `${name} (${relation}) chose ${email} on the form.`,
      none: (child: string) => `No parent signs in to Rahat for ${child} yet.`,
      failedOnAccept: "Rahat couldn't give it when the application was accepted.",
      pending: (name: string, child: string) => `${name} has a Rahat sign-in, and hasn't confirmed that ${child} is their child yet.`,
      confirmed: (name: string, child: string, when: string) => `${name} signs in to Rahat, and confirmed ${child} on ${when}.`,
      denied: (name: string, child: string, when: string) =>
        `${name} said on ${when} that ${child} isn't their child. Check the email with the family.`,
      onRecord: "To correct the email, give the sign-in to the other parent or remove it, use the child's record.",
      give: "Give sign-in",
      done: {
        created: (email: string) => `Done. The sign-in is ready, and a welcome email went to ${email}.`,
        existing: (email: string) => `Done. ${email} already had a Rahat sign-in, so the child was added to it and an email went to them.`,
        notEmailed: "Done, but the welcome email couldn't be sent: tell the family how to sign in yourself.",
      },
      errors: {
        notAccepted: "A parent's sign-in is given once the application is accepted.",
        noEmail: "The application has no sign-in email to give.",
        admin: "That email is a school admin's sign-in, which is never also a parent's. Ask the family for another email.",
        // The sign-in of an account that belongs to no school and no family
        // (20261124010000). The words do not say whose it is.
        notForFamilies: "That email cannot be a parent's sign-in. Ask the family for another email.",
        otherParent:
          "That email already signs in for another parent at your school, so it wasn't given to this record. If they are the same person, ask Rahat's team to join the two records.",
        unavailable: "Sign-ins can't be given just now. Try again later.",
        notAllowed: "Only staff who admit children can give a parent their sign-in.",
        tryAgain: "Couldn't reach Rahat just now. Try again in a moment.",
        couldntSave: "Couldn't give the sign-in. Try again in a moment.",
        invalidEmail: "That email address doesn't look right.",
        unchanged: "That is already the email this parent signs in with.",
        notOnRecord: "That parent isn't on this child's record any more. Reload the page.",
        noSignIn: "That parent doesn't sign in to Rahat any more. Reload the page.",
        hiddenRecord: "This child's admission was taken back, so no sign-in is given or sent for this record. Use the record of the child who was admitted instead.",
        stillSignsIn: (names: string) => `The sign-in was given, but ${names} still signs in too. Take that sign-in away below.`,
      },
    },
    /** An entry-level application on its first list (step 21a). */
    /** Where the child stands on the lists (steps 21a and 21b); `next`: another list follows this one. */
    offer: {
      notYet: (day: string) => `The entry ${t.Classes} are admitted from their lists. The first list goes up on ${day}.`,
      notOnList: "Not on the first list yet: build and publish it on the Lists page.",
      waiting: (r: Round, place: number, seats: string, next: boolean) =>
        `${LIST[r]}: waiting list ${place} for ${seats}.${next ? " The next list may offer a seat." : " It was the scheme's last list."}`,
      draw: (r: Round) => `${LIST[r]}: in a draw of lots, not held yet.`,
      offered: (r: Round, seats: string, deadline: string) =>
        `${LIST[r]}: offered a seat in ${seats}. The family has until ${deadline} to complete the admission, with the originals of its claims.`,
      offeredNoDeadline: (r: Round, seats: string) => `${LIST[r]}: offered a seat in ${seats}, with the originals of its claims to see.`,
      admitted: (r: Round) => `Admitted from the ${LIST[r].toLowerCase()}.`,
      ended: {
        turned_down: (when: string, next: boolean) => `The family turned the seat down on ${when}.${next ? " It passes to the waiting list in the next list." : ""}`,
        lapsed: (when: string, next: boolean) =>
          `The time to complete the admission passed; marked on ${when}.${next ? " The seat passes to the waiting list in the next list." : ""}`,
        original_mismatch: (when: string, claim: string, next: boolean) =>
          `The offer was withdrawn on ${when}: the original for "${claim}" didn't match its upload. That claim counts no points; the child stays ${next ? "for the next list" : "on the waiting list"}.`,
      },
      turnDown: "Turned down…",
      turnDownAsk: "Record that the family turned the seat down? The application is withdrawn and the seat passes down the waiting list. No email goes: the family told you.",
      turnDownYes: "Record it",
      lapse: "Mark lapsed…",
      lapseAsk: (deadline: string) =>
        `The time to complete the admission ended on ${deadline}. Mark the seat lapsed? The application is withdrawn, the seat passes down, and Rahat emails the family.`,
      lapseYes: "Mark lapsed",
      noteLabel: "A note",
      noteHint: "Optional, for the school's own record.",
      cancel: "Cancel",
      done: { turned_down: "Recorded.", lapsed: "Marked lapsed.", original_mismatch: "The offer is withdrawn." } as Record<"turned_down" | "lapsed" | "original_mismatch", string>,
      emailed: (to: string) => `Emailed ${to}.`,
      notEmailed: "The email couldn't go, so tell the family another way.",
    },
    test: {
      label: "Test result",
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
      offerClosed: "This offer isn't open any more. Reload the page.",
      notLapsed: "The family still has time: mark it lapsed after its last day.",
      offerClaim: "That claim didn't earn points, so its original isn't checked.",
      notOffered: `A child for the entry ${t.Classes} is admitted only when offered a seat on a list that is up.`,
      originals: "Tick the original of every claim that earned points first.",
    },
  };
}

export type ApplicationCopy = ReturnType<typeof applicationCopy>;
