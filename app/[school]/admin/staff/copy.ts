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
import { andList } from "../subjects/copy";

export type StaffCopy = ReturnType<typeof staffCopy>;

/**
 * Why the ticks of Rahat's default kinds cannot be changed for now (#186, the
 * owner's decision of 1 October 2026): no page checks a kind's ticks until the
 * staff pages are rebuilt, so an edit would change nothing and mislead. The
 * edit form shows it, and updateKind refuses with it.
 */
const TICKS_PAUSED =
  "For now the ticks of Rahat's default kinds stay as they are: editing them would not change what anyone can do yet.";

export function staffCopy(t: Terms) {
  return {
    /** The school's words, for sentences built outside this file (the permission catalogue). */
    terms: t,
    title: "Staff",
    intro: `Everyone who works at your school: their post title, their kind of account in Rahat, and when they joined. Below, who is Class teacher of each ${t.Section} and who holds your school's other responsibilities; who teaches what has its own page.`,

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
      designation: "Post title",
      designationHint: "From your school's list of post titles.",
      noDesignation: "None",
      joinedOn: "Joined on",
      leftOn: "Left on",
      optional: "Optional",
    },

    designations: {
      heading: "Post titles",
      intro: "Your school's post titles, under the kind of account each belongs to. Every school starts with the usual ones in CBSE schools: rename any, stop using any, or add your own. A title says what the post is; the kind of account says what the person can do in Rahat.",
      untied: "Your own titles",
      usually: (classes: string) => `Usually ${classes}`,
      add: "Add a post title",
      addLabel: "Post title",
      adding: "Adding…",
      added: (name: string) => `Added ${name}.`,
      empty: "No post titles yet.",
      rename: "Rename",
      renameAria: (name: string) => `Rename the post title ${name}`,
      renameHeading: (name: string) => `Rename ${name}`,
      archiveAria: (name: string) => `Stop using the post title ${name}`,
      archiving: "Stopping…",
      restoreAria: (name: string) => `Use the post title ${name} again`,
      restoring: "Restoring…",
      renamed: (name: string) => `Renamed to ${name}.`,
      remove: "Remove",
      removeAria: (name: string) => `Remove the post title ${name}`,
      removeQuestion: (name: string) => `Remove ${name}? Only a post title nobody holds can be removed.`,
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
      intro: "Your school's kinds of account: what each is for, and what is ticked for it. Rahat starts every school with these; rename them, retire them, or add your own.",
      /**
       * Said once, under the intro (#186): the ticks are a record, not a
       * control, until the staff pages are rebuilt. `originals` are the
       * school's names for the five original kinds, which keep the access
       * Rahat has always given them; every other kind gets the same limited
       * access, the role word "custom" (lib/permissions/catalogue.ts).
       */
      ticksNotice: (originals: readonly string[]) =>
        originals.length === 0
          ? "The ticks are not in force yet. For now Rahat decides what a person can do from their kind alone, whatever is ticked. Ticking or unticking takes effect when the pages your staff use are rebuilt."
          : `The ticks are not in force yet. For now Rahat decides what a person can do from their kind alone: ${andList(originals)} ${originals.length === 1 ? "keeps the access Rahat has always given it" : "keep the access Rahat has always given them"}, and every other kind, including the ones you add, gets the same limited access, whatever is ticked. Ticking or unticking takes effect when the pages your staff use are rebuilt.`,
      builtIn: "Rahat default",
      noSignIn: "No sign-in",
      retired: "Retired",
      holders: (n: number) => (n === 0 ? "Nobody on it" : n === 1 ? "1 person on it" : `${n} people on it`),
      version: (v: number) => `Version ${v}`,
      /** The heading over a kind's ticks on its card: what is ticked, not a promise. */
      ticked: "Ticked for this kind",
      /** The legend over the tick boxes, when adding a kind or changing one of the school's own. */
      canDo: "Tick what this kind should be able to do",
      nothing: "Nothing in Rahat: on the school's record only.",
      noneTicked: "Nothing ticked.",
      codesPaused: TICKS_PAUSED,
      // Not "can do everything": the database keeps health information from
      // the admin (#64), and no tick is in force yet (#186).
      adminFixed: "The Admin kind holds every tick and cannot be changed.",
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
      // Beside every tick, from the catalogue's enforcedBy (#186): who refuses
      // it today, by kind, never by the tick.
      enforcedBoth: "Only the Admin: Rahat's screens and the database both check this",
      enforcedDatabase: "Not in force yet: today the database decides this by kind, whatever is ticked",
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

    /** Who is Class teacher of each Section (docs/school-architecture.md, part 7). */
    classTeachers: {
      heading: "Class teachers",
      intro: `Who is Class teacher of each ${t.Section} in the session shown. A ${t.Section} may have a Class teacher and a co-class teacher, two Class teachers, or none for a while. Only you assign them; every member of staff can see who they are.`,
      sessionNav: "Session",
      currentMark: "(current)",
      noSession: "Class teachers are set for each academic session. Add your session first.",
      noSessionLink: "Go to Session and terms",
      noSections: (session: string) => `No ${t.Sections} in ${session} yet.`,
      noSectionsLink: `Go to ${t.Classes} and ${t.Sections}`,
      noStaff: "Nobody on your staff can sign in yet. Add them above first.",
      listLabel: (session: string) => `Class teachers in ${session}`,
      none: "No Class teacher yet",
      kinds: { class_teacher: "Class teacher", co_class_teacher: "Co-class teacher" } as Record<string, string>,
      since: (on: string) => `from ${on}`,
      between: (from: string, to: string) => `${from} to ${to}`,
      assign: "Assign",
      assignAria: (label: string) => `Assign a Class teacher to ${label}`,
      assignHeading: (label: string) => `Assign a Class teacher to ${label}`,
      assigning: "Assigning…",
      assigned: (name: string, kind: string, label: string) => `${name} is ${kind} of ${label}.`,
      end: "Ends on",
      endAria: (name: string, label: string) => `End ${name}'s time as Class teacher of ${label}`,
      endConfirm: "End it",
      ending: "Ending…",
      ended: (name: string, on: string) => `${name}'s responsibility ended on ${on}.`,
      earlier: (n: number) => `Earlier (${n})`,
      fields: {
        staff: "Who",
        kind: "As",
        from: "From",
        endsOn: "Ends on",
      },
    },

    /** The school's own responsibilities, and who holds each. */
    responsibilities: {
      heading: "Other responsibilities",
      intro: "In charge of a part of the school, head of department, examination duty: every school starts with the usual ones, and you can stop using any or add your own. Who holds each is kept with dates. Class teacher is built into Rahat and set above.",
      kinds: {
        heading: "Your school's responsibilities",
        add: "Add a responsibility",
        addLabel: "Responsibility",
        adding: "Adding…",
        added: (label: string) => `Added ${label}.`,
        empty: "None yet. Add one, such as Head of department.",
        remove: "Remove",
        removeAria: (label: string) => `Remove the responsibility ${label}`,
        removeQuestion: (label: string) => `Remove ${label}? Only a responsibility nobody has held can be removed.`,
        removeConfirm: "Remove",
        removing: "Removing…",
        removed: (label: string) => `Removed ${label}.`,
        stop: "Stop using",
        stopAria: (label: string) => `Stop using the responsibility ${label}`,
        useAgain: "Use again",
        useAgainAria: (label: string) => `Use the responsibility ${label} again`,
        saving: "Saving…",
        stopped: (label: string) => `Stopped using ${label}. It stays on everyone who held it.`,
        usedAgain: (label: string) => `${label} is in use again.`,
        stoppedNote: "Not in use: no longer given, still on everyone who held it.",
      },
      list: {
        heading: "Who holds what",
        empty: "Nobody holds one yet.",
        noKinds: "Add a responsibility first.",
        assign: "Assign",
        assignHeading: "Assign a responsibility",
        assigning: "Assigning…",
        assigned: (name: string, label: string) => `${name} holds ${label}.`,
        /** "Head of department · Mathematics · from 1 April 2026" */
        where: (parts: readonly string[]) => parts.join(" · "),
        none: "None",
        since: (on: string) => `from ${on}`,
        between: (from: string, to: string) => `${from} to ${to}`,
        end: "Ends on",
        endAria: (name: string, label: string) => `End ${name}'s time as ${label}`,
        endConfirm: "End it",
        ending: "Ending…",
        ended: (name: string, on: string) => `${name}'s responsibility ended on ${on}.`,
        earlier: (n: number) => `Earlier (${n})`,
        fields: {
          staff: "Who",
          kind: "Responsibility",
          section: t.Section,
          classLevel: t.Class,
          subject: "Subject",
          whereHint: `Where it applies, if anywhere: a ${t.Section}, a ${t.Class} or a subject.`,
          from: "From",
          endsOn: "Ends on",
        },
      },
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
      designationRequired: "Give the post title.",
      designationTooLong: `A post title is at most ${FIELD_LIMITS.designationName} characters.`,
      designationDuplicate: "Your school already has that post title.",
      designationInUse: "Someone holds that post title. Change theirs first, or stop using it instead.",
      kindNameRequired: "Give the kind a name.",
      kindNameTooLong: `A kind's name is at most ${FIELD_LIMITS.kindName} characters.`,
      kindDuplicate: "Your school already has a kind with that name.",
      descriptionRequired: "Say in a sentence or two what this person does.",
      descriptionTooLong: `Keep the description under ${FIELD_LIMITS.kindDescription} characters.`,
      codesInvalid: "One of those isn't something a kind can do.",
      adminOnly: "School set-up and managing staff stay with the Admin.",
      adminKindFixed: "The Admin kind cannot be changed or retired.",
      builtInCodesPaused: TICKS_PAUSED,
      signInsUnavailable: "Sign-ins aren't wired up on this copy of Rahat yet.",
      gone: "That is no longer there. Reload the page.",
      tooManySuggestions: "Too many suggestions at once. Wait a moment and try again.",
      // Class teachers and responsibilities (step 4b)
      holdsAssignments: "They still teach a group or hold a responsibility. End those first, or record the date they left instead.",
      staffRequired: "Choose who.",
      responsibilityRequired: "Choose the responsibility.",
      responsibilityUnknown: "That responsibility is not on your school's list. Reload the page.",
      sectionRequired: `Choose the ${t.Section}.`,
      fromRequired: "Give the date it starts.",
      endsBeforeStarts: "It cannot end before it started.",
      alreadyHolds: "They already hold this.",
      assignmentGone: "That assignment is no longer there. Reload the page.",
      responsibilityLabelRequired: "Give it a name, such as Head of department.",
      responsibilityLabelTooLong: `Keep the name to ${FIELD_LIMITS.responsibilityLabel} characters.`,
      responsibilityDuplicate: "Your school already has that responsibility.",
      responsibilityReserved: "Class teacher and co-class teacher are built into Rahat already.",
      responsibilityInUse: "Someone holds or has held that responsibility, so it stays on the list.",
      // The staff presets (#225)
      responsibilityRetired: "Your school has stopped using that responsibility. Use it again first.",
      responsibilityPresetKept: "Rahat's usual responsibilities are stopped, not removed. Use Stop using instead.",
      classesUnknown: `Choose ${t.Classes} from your school, each once.`,
    },
  };
}
