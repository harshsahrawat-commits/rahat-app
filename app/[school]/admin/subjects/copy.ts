/**
 * The words of the Subjects pages of School set-up: the school's own list of
 * subjects, and which are taught in each Class (docs/school-architecture.md,
 * part 6). The actions in app/actions/setup-subjects.ts return these too, so a
 * refusal reads the same wherever it is shown.
 *
 * Every word for Class and Section comes from the school's terms (lib/terms.ts).
 * Nothing outside School set-up reads these subjects yet (step 3 of the
 * rebuild), so nothing here promises what a subject does elsewhere.
 */

import type { Terms } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";
import { MAX_SUBJECTS_AT_ONCE } from "./logic";

/** "Hindi", "Hindi and Sanskrit", "Hindi, Sanskrit and French". */
export function andList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** A long name cut short enough to quote in a sentence. */
function clip(name: string): string {
  return name.length > 30 ? `${name.slice(0, 30)}…` : name;
}

export type AddedSubjects = { added: string[]; alreadyListed: string[]; noLongerOffered: string[] };

export function subjectsCopy(t: Terms) {
  const classes = (n: number) => (n === 1 ? t.Class : t.Classes);
  return {
    title: "Subjects",
    intro: `Your school's subjects, named your way, and which are taught in each ${t.Class}.`,
    sessionNav: "Session",
    currentMark: "(current)",

    list: {
      heading: "Your subjects",
      addLabel: "Add subjects",
      addHint: "One per line, or separated by commas.",
      add: "Add subjects",
      adding: "Adding…",
      addResult: ({ added, alreadyListed, noLongerOffered }: AddedSubjects) => {
        const parts: string[] = [];
        if (added.length === 1) parts.push(`Added ${added[0]}.`);
        else if (added.length > 1) parts.push(`Added ${added.length}.`);
        if (alreadyListed.length > 0) parts.push(`Already on your list: ${alreadyListed.join(", ")}.`);
        if (noLongerOffered.length > 0) {
          const one = noLongerOffered.length === 1;
          parts.push(
            `${andList(noLongerOffered)} ${one ? "is" : "are"} under No longer offered. Offer ${one ? "it" : "them"} again from there.`,
          );
        }
        return parts.join(" ");
      },
      empty: "No subjects yet. Add the subjects your school teaches, named as your school names them.",
      shortName: (short: string) => `Short name: ${short}`,
      taughtIn: (count: number, session: string) =>
        count === 0 ? `Not taught in any ${t.Class} in ${session}` : `Taught in ${count} ${classes(count)} in ${session}`,
      edit: "Edit",
      editAria: (name: string) => `Edit ${name}`,
      editHeading: (name: string) => `Change ${name}`,
      fields: {
        name: "Name",
        shortName: "Short name",
        shortNameHint: "Optional, such as Maths or EVS.",
      },
      remove: "Remove",
      removeAria: (name: string) => `Remove ${name}`,
      removeQuestion: (name: string) => `This removes ${name} from your list. It is not taught in any ${t.Class}.`,
      removed: (name: string) => `${name} removed.`,
      archive: "Stop offering it",
      archiveAria: (name: string) => `Stop offering ${name}`,
      archiving: "Stopping…",
      archiveQuestion: (name: string) =>
        `${name} stays in the ${t.Classes} where it was taught in sessions that have ended. It is no longer listed when you choose a ${t.Class}'s subjects.`,
      archived: (name: string) => `${name} is no longer offered.`,
      /** Why a subject can be neither removed nor stopped: it is taught in a session that has not ended. */
      stillTaught: (parts: readonly { count: number; session: string }[]) =>
        `Taught in ${andList(parts.map((p) => `${p.count} ${classes(p.count)} in ${p.session}`))}. To stop offering it, set it to Not taught there first.`,
      archivedToggle: (n: number) => `No longer offered (${n})`,
      archivedNote: `These stay in the sessions where they were taught. They are not listed when you choose a ${t.Class}'s subjects.`,
      restore: "Offer it again",
      restoreAria: (name: string) => `Offer ${name} again`,
      restoring: "Offering…",
      restored: (name: string) => `${name} is offered again.`,
    },

    taught: {
      heading: `Subjects taught in each ${t.Class}`,
      listLabel: (session: string) => `Subjects taught in each ${t.Class} in ${session}`,
      noSession: "Subjects are set for each academic session. Add your session first.",
      noSessionLink: "Go to Session and terms",
      noClasses: `Add your ${t.Classes} first.`,
      noClassesLink: `Go to ${t.Classes} and ${t.Sections}`,
      noSubjects: "Add your subjects first.",
      whole: (names: readonly string[]) => `To the whole ${t.Section}: ${names.join(", ")}`,
      choice: (choice: string, names: readonly string[]) => `${choice}, chosen by each child: ${names.join(", ")}`,
      none: "None set yet",
    },

    classPage: {
      title: (className: string) => `Subjects taught in ${className}`,
      back: "← Subjects",
      noSubjectsLink: "Go to Subjects",
      streamsHint: `Streams such as Science or Commerce are not set here. Mark each subject children may choose as Chosen by each child, under one choice such as Elective. If your ${t.Sections} follow streams, name them that way, such as XI-Science.`,
      formLabel: (className: string, session: string) => `Subjects taught in ${className} in ${session}`,
      options: {
        none: "Not taught",
        whole: `To the whole ${t.Section}`,
        choice: "Chosen by each child",
      },
      archivedTag: "No longer offered",
      archivedLegend: (name: string) => `${name}, no longer offered`,
      choiceName: "Choice name",
      chooseChoice: "Choose one",
      newChoice: "A new choice…",
      newChoiceName: "Name of the new choice",
      choiceHint:
        "Subjects with the same choice name are the options a child picks from, such as Second language: Hindi, Sanskrit, French.",
      save: "Save",
      saveAndNext: (next: string) => `Save and go to ${next}`,
      saving: "Saving…",
      saved: "Saved.",
      copyTo: {
        heading: `Copy these subjects to other ${t.Classes}`,
        hint: (className: string) => `Copies the subjects saved for ${className}, and how each is taught.`,
        unsaved: "Some changes on this page are not saved yet. Copying uses what is saved.",
        legend: `${t.Classes} to copy to`,
        selectAll: "Select all",
        selectNone: "Select none",
        button: (names: readonly string[]) =>
          names.length === 0
            ? `Copy to other ${t.Classes}`
            : names.length === 1
              ? `Copy to ${names[0]}`
              : `Copy to ${names.length} ${t.Classes}`,
        question: (names: readonly string[], session: string) =>
          `This replaces the subjects set for ${andList(names)} in ${session}.`,
        confirm: "Copy",
        copying: "Copying…",
        done: (names: readonly string[]) => `Copied to ${andList(names)}.`,
        chooseOne: `Choose at least one ${t.Class} to copy to.`,
      },
      startFrom: {
        heading: `Start from another ${t.Class}`,
        hint: `Uses the subjects of a ${t.Class} that already has them in this session.`,
        label: `${t.Class} to copy from`,
        choose: "Choose one",
        button: "Copy its subjects here",
        question: (here: string, from: string, session: string) =>
          `This replaces the subjects set for ${here} in ${session} with those of ${from}.`,
        confirm: "Copy",
        copying: "Copying…",
        done: (from: string) => `Copied the subjects of ${from}.`,
        chooseOne: `Choose the ${t.Class} to copy from.`,
      },
    },

    errors: {
      listEmpty: "Write at least one subject, such as English.",
      tooMany: `Add up to ${MAX_SUBJECTS_AT_ONCE} subjects at a time.`,
      listNameTooLong: (name: string) =>
        `${clip(name)} is too long. Keep each subject's name to ${FIELD_LIMITS.subjectName} characters.`,
      nameRequired: "Give the subject a name, such as English.",
      nameTooLong: "That name is too long.",
      shortNameTooLong: `Keep the short name to ${FIELD_LIMITS.subjectShortName} characters.`,
      duplicate: (name: string) => `There is already a subject called ${name}.`,
      duplicateArchived: (name: string) => `There is already a subject called ${name}, under No longer offered.`,
      addedMeanwhile: "One of these subjects was added a moment ago. Look at your list and try again.",
      gone: "That subject no longer exists.",
      removeTaught: (name: string) => `${name} is taught in at least one ${t.Class}, so it cannot be removed.`,
      archiveTaught: (name: string, sessions: readonly string[]) =>
        `${name} is still taught in ${andList(sessions)}. Set it to Not taught there first.`,
      archiveTaughtNow: (name: string) =>
        `${name} is still taught in a current or later session. Set it to Not taught there first.`,
      sessionGone: "That session no longer exists.",
      classGone: `That ${t.Class} no longer exists.`,
      changedMeanwhile: "These subjects were changed a moment ago. Reload the page and try again.",
      /** #1020: a subject the whole Section stops being taught closes its group, which a child's later mark holds open. */
      taughtHasMarks: `A child has a mark in a test of one of these subjects dated after today, so that ${t.Section}'s group for it can't close yet. Ask the teacher to correct the test's date or the mark first.`,
      outOfDate: "This page is out of date. Reload it and try again.",
      choiceRequired: "Give the choice a name, such as Second language.",
      choiceTooLong: `Keep the choice name to ${FIELD_LIMITS.choiceName} characters.`,
      choiceNotChosen: "Choose a choice name from the list.",
      notOffered: (name: string) => `${name} is no longer offered. Offer it again on the Subjects page first.`,
      copyNothingChosen: `Choose at least one ${t.Class} to copy to.`,
      copyOntoItself: `A ${t.Class} cannot be copied onto itself.`,
    },
  };
}

export type SubjectsCopy = ReturnType<typeof subjectsCopy>;
