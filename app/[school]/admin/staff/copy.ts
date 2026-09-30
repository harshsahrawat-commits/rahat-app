/**
 * The words of the Staff page of School set-up: the school's staff, their
 * designations, and the school's own kinds of account (docs/staff-kinds.md).
 * The actions in app/actions/setup-staff.ts and setup-kinds.ts return these
 * too, so a refusal reads the same wherever it is shown.
 *
 * "Kind of account" is the phrase on screen; "role" never appears, because
 * a school's Head of Department is a responsibility, not a kind of account
 * (docs/school-architecture.md, part 7).
 */

import type { Terms } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";

export type StaffCopy = ReturnType<typeof staffCopy>;

export function staffCopy(t: Terms) {
  return {
    /** The school's words, for sentences built outside this file (the permission catalogue). */
    terms: t,
    title: "Staff",
    intro: `Everyone who works at your school: their designation, their kind of account in Rahat, and when they joined. Who is Class teacher of each ${t.Section}, and who teaches what, come next.`,

    list: {
      heading: "Your staff",
      empty: "No staff yet. Add the people who work at your school; each gets a kind of account that says what they can do in Rahat.",
      add: "Add a staff member",
      adding: "Adding…",
      added: (name: string, signIn: "created" | "existing" | "none", emailed: boolean) =>
        signIn === "none"
          ? `Added ${name}. This kind of account has no sign-in.`
          : signIn === "existing"
            ? `Added ${name}. They already had a Rahat sign-in; it now works for your school${emailed ? ", and we have emailed them" : ""}.`
            : `Added ${name}. Their sign-in is ready${emailed ? ", and we have emailed them how to sign in" : "; tell them to sign in with their email address"}.`,
      noSignIn: "No sign-in",
      signInReady: "Sign-in ready",
      editAria: (name: string) => `Edit ${name}`,
      editHeading: (name: string) => `Change ${name}`,
      left: (on: string) => `Left ${on}`,
      joined: (on: string) => `Joined ${on}`,
      edit: "Edit",
      save: "Save",
      saving: "Saving…",
      saved: (name: string) => `Saved ${name}.`,
      cancel: "Cancel",
      remove: "Remove",
      removeAria: (name: string) => `Remove ${name}`,
      removeQuestion: (name: string) =>
        `Remove ${name} from your school's staff? Their sign-in stops working for your school at once. Nothing else is deleted.`,
      removeConfirm: "Remove",
      removing: "Removing…",
      removed: (name: string) => `Removed ${name}.`,
      signOut: "Sign out of all their devices",
      signOutAria: (name: string) => `Sign ${name} out of all their devices`,
      signOutQuestion: (name: string) =>
        `Sign ${name} out everywhere? They will need a new code to sign in again. Use this for a lost phone or a person who has left.`,
      signOutConfirm: "Sign out everywhere",
      signingOut: "Signing out…",
      signedOut: (name: string, n: number) =>
        n === 0 ? `${name} was not signed in anywhere.` : `Signed ${name} out of ${n === 1 ? "one device" : `${n} devices`}.`,
    },

    fields: {
      name: "Full name",
      email: "Email address",
      emailHint: "Their sign-in. A six-digit code is emailed to it; there is no password.",
      kind: "Kind of account",
      kindHint: "What they can do in Rahat. Change the kinds, or add your own, below.",
      designation: "Designation",
      designationHint: "The post title, from your school's list.",
      noDesignation: "None",
      joinedOn: "Joined on",
      leftOn: "Left on",
      optional: "Optional",
    },

    designations: {
      heading: "Designations",
      intro: "Your school's post titles: TGT, PRT, Laboratory Assistant, Bus Conductor. A title says what the post is; the kind of account says what the person can do in Rahat.",
      add: "Add a designation",
      addLabel: "Designation",
      adding: "Adding…",
      added: (name: string) => `Added ${name}.`,
      empty: "No designations yet.",
      rename: "Rename",
      renameAria: (name: string) => `Rename the designation ${name}`,
      renameHeading: (name: string) => `Rename ${name}`,
      archiveAria: (name: string) => `Stop using the designation ${name}`,
      archiving: "Stopping…",
      restoreAria: (name: string) => `Use the designation ${name} again`,
      restoring: "Restoring…",
      renamed: (name: string) => `Renamed to ${name}.`,
      remove: "Remove",
      removeAria: (name: string) => `Remove the designation ${name}`,
      removeQuestion: (name: string) => `Remove ${name}? Only a designation nobody holds can be removed.`,
      removeConfirm: "Remove",
      removing: "Removing…",
      removed: (name: string) => `Removed ${name}.`,
      archive: "Stop using",
      archived: (name: string) => `${name} is no longer offered for new staff.`,
      restore: "Use again",
      restored: (name: string) => `${name} is offered again.`,
      archivedHeading: "No longer used",
    },

    kinds: {
      heading: "Kinds of account",
      intro: "What each kind of account can do in Rahat. Rahat starts every school with these; rename them, change what they can do, or add your own.",
      builtIn: "Rahat default",
      noSignIn: "No sign-in",
      retired: "Retired",
      holders: (n: number) => (n === 0 ? "Nobody on it" : n === 1 ? "1 person on it" : `${n} people on it`),
      version: (v: number) => `Version ${v}`,
      canDo: "Can do",
      nothing: "Nothing in Rahat: on the school's record only.",
      adminFixed: "The Admin kind can do everything and cannot be changed.",
      editAria: (name: string) => `Edit the kind ${name}`,
      editHeading: (name: string) => `Change the kind ${name}`,
      restoreAria: (name: string) => `Use the kind ${name} again`,
      restoring: "Restoring…",
      edit: "Edit",
      save: "Save",
      saving: "Saving…",
      saved: (name: string) => `Saved ${name}.`,
      cancel: "Cancel",
      retire: "Retire",
      retireAria: (name: string) => `Retire the kind ${name}`,
      retireQuestion: (name: string) =>
        `Retire ${name}? Nobody new can be put on it. The people already on it keep it until you move them.`,
      retireConfirm: "Retire",
      retiring: "Retiring…",
      retiredDone: (name: string) => `Retired ${name}.`,
      restore: "Use again",
      restored: (name: string) => `${name} can be given again.`,
      enforcedApp: "Checked by Rahat's screens",
      enforcedDatabase: "Checked by the database",
      enforcedBoth: "Checked by both",
      enforcedNothing: "Not built yet: grants nothing today",

      add: "Add a kind",
      addHeading: "Add a kind of account",
      addIntro: "Name it, and describe in plain words what the person does. Rahat will suggest what they should be able to do in Rahat; you tick what is right and approve.",
      nameLabel: "Name",
      namePlaceholder: "Bus conductor",
      descriptionLabel: "What does this person do?",
      descriptionPlaceholder:
        "Looks after the buses and needs to know which children ride which route and their parents' numbers.",
      suggest: "Suggest what they can do",
      suggesting: "Thinking…",
      suggested: (n: number) =>
        n === 0
          ? "Rahat suggests nothing for this description. Tick what this kind should be able to do, if anything."
          : `Rahat suggests ${n === 1 ? "one thing" : `${n} things`}. Tick or untick, then approve.`,
      suggestUnavailable: "Rahat couldn't make a suggestion just now. Tick what this kind should be able to do, then approve.",
      reasonFor: (code: string) => `Why ${code}`,
      approve: "Approve this kind",
      approving: "Approving…",
      approved: (name: string) => `Added ${name}. You can now put staff on it.`,
      neverProposed: "Rahat never suggests School set-up or managing staff: those stay with the Admin.",
    },

    errors: {
      nameRequired: "Give the person's name.",
      nameTooLong: `A name is at most ${FIELD_LIMITS.fullName} characters.`,
      emailRequired: "Give their email address: it is their sign-in.",
      emailInvalid: "That doesn't look like an email address.",
      emailNotNeeded: "This kind of account has no sign-in, so it needs no email address.",
      kindRequired: "Choose a kind of account.",
      kindRetired: "That kind of account has been retired. Choose another.",
      kindNoSignIn: "That kind of account cannot sign in, so it cannot be given to someone with a sign-in.",
      alreadyStaff: "That email address is already on your school's staff.",
      lastAdmin: "Your school's last admin cannot be removed or changed to another kind.",
      leftBeforeJoined: "A person cannot leave before they joined.",
      badDate: "Give the date as a full date.",
      designationRequired: "Give the designation.",
      designationTooLong: `A designation is at most ${FIELD_LIMITS.designationName} characters.`,
      designationDuplicate: "Your school already has that designation.",
      designationInUse: "Someone holds that designation. Change theirs first, or stop using it instead.",
      kindNameRequired: "Give the kind a name.",
      kindNameTooLong: `A kind's name is at most ${FIELD_LIMITS.kindName} characters.`,
      kindDuplicate: "Your school already has a kind with that name.",
      descriptionRequired: "Say in a sentence or two what this person does.",
      descriptionTooLong: `Keep the description under ${FIELD_LIMITS.kindDescription} characters.`,
      codesInvalid: "One of those isn't something a kind can do.",
      adminOnly: "School set-up and managing staff stay with the Admin.",
      adminKindFixed: "The Admin kind cannot be changed or retired.",
      signInsUnavailable: "Sign-ins aren't wired up on this copy of Rahat yet.",
      gone: "That is no longer there. Reload the page.",
      tooManySuggestions: "Too many suggestions at once. Wait a moment and try again.",
    },
  };
}
