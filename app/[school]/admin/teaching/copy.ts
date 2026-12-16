/**
 * The words of the "Who teaches what" page of School set-up: the teaching
 * groups Rahat makes for each subject taught to a whole Section, the groups
 * the admin makes for chosen subjects, practicals and extra lessons, and who
 * teaches each (docs/school-architecture.md, parts 6 and 7). The actions in
 * app/actions/setup-teaching.ts return these too, so a refusal reads the
 * same wherever it is shown.
 *
 * Every word for Class and Section comes from the school's terms
 * (lib/terms.ts). Plain apostrophes, sentence case, no exclamation marks.
 */

import type { Terms } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";
import { andList } from "../subjects/copy";

export type TeachingCopy = ReturnType<typeof teachingCopy>;

export function teachingCopy(t: Terms) {
  return {
    title: "Who teaches what",
    intro: `Which teacher teaches each subject: to a whole ${t.Section}, or to a teaching group you make yourself, drawn from one or more ${t.Sections}. A group can have more than one teacher, and a teacher can teach many groups.`,
    sessionNav: "Session",
    currentMark: "(current)",
    noSession: "Teaching is set for each academic session. Add your session first.",
    noSessionLink: "Go to Session and terms",
    noStaff: "Nobody on your staff can sign in yet. Add your teachers first.",
    noStaffLink: "Go to Staff",

    whole: {
      heading: `Subjects taught to the whole ${t.Section}`,
      intro: `Rahat makes a teaching group for each subject taught to a whole ${t.Section}, such as Mathematics for 8-B, as soon as the subject is set for the ${t.Class}. Choose who teaches each.`,
      listLabel: (session: string) => `Subjects taught to the whole ${t.Section} in ${session}`,
      noClasses: `Add your ${t.Classes} and ${t.Sections} first.`,
      noClassesLink: `Go to ${t.Classes} and ${t.Sections}`,
      noSubjects: (session: string) =>
        `No subject is taught to a whole ${t.Section} in ${session} yet. Set the subjects taught in each ${t.Class} first.`,
      noSubjectsLink: "Subjects",
      noSections: (className: string) => `No ${t.Sections} of ${className} in this session.`,
      /** "Mathematics for 8-B" */
      groupLabel: (subject: string, section: string) => `${subject} for ${section}`,
      noGroup: "Rahat has not made this group yet. Reload the page.",
    },

    groups: {
      heading: "Groups for chosen subjects and other groups",
      intro: `For a subject chosen by each child, a practical taught in batches, or extra lessons: make a group, say which ${t.Sections} its children come from, choose its teachers and tick its children.`,
      make: "Add group",
      makeHeading: "Add group",
      making: "Making…",
      made: (name: string) => `Made ${name}.`,
      fields: {
        subject: "Subject",
        chooseSubject: "Choose one",
        name: "Name",
        nameHint: `Such as Sanskrit for ${t.Class} IX, or Physics practical, batch 2.`,
        sections: `${t.Sections} its children come from`,
        sectionsHint: `Tick one or more, all of one ${t.Class}. A group for a subject chosen by each child usually draws from every ${t.Section} of the ${t.Class}.`,
      },
      empty: "No groups of your own yet.",
      listLabel: (session: string) => `Groups in ${session}`,
      from: (labels: readonly string[]) => `From ${andList(labels)}`,
      fromNone: `From no ${t.Section} yet`,
      addSection: `Add a ${t.Section}`,
      addSectionAria: (name: string) => `Add a ${t.Section} to ${name}`,
      addSectionLabel: t.Section,
      addingSection: "Adding…",
      sectionAdded: (label: string, name: string) => `${label} is now part of ${name}.`,
      close: "Close group",
      closeAria: (name: string) => `Close the group ${name}`,
      closeQuestion: (name: string) =>
        `Close ${name}? Its teachers' assignments end today, and teachers and children due to join it later are taken off it. The group is kept under Earlier, with its records.`,
      closeConfirm: "Close it",
      closing: "Closing…",
      closed: (name: string) => `Closed ${name}.`,
      closedOn: (on: string) => `Closed ${on}`,
      earlier: (n: number) => `Earlier (${n})`,
    },

    /**
     * The children of a group the admin made (the My calendar plan, pull
     * request 7): ticked from the children placed today in its Sections.
     * Notices and meetings sent to the group reach their families.
     */
    children: {
      heading: "Children",
      count: (n: number) => (n === 0 ? "No children ticked yet" : n === 1 ? "1 child" : `${n} children`),
      choose: "Choose children",
      chooseAria: (name: string) => `Choose the children of ${name}`,
      legend: (name: string) => `Children of ${name}`,
      hint: `Tick the children who belong to this group, from the children in its ${t.Sections} today. Notices and meetings sent to the group reach their families.`,
      noneToTick: `No child is placed in its ${t.Sections} today.`,
      allOf: (label: string) => `All of ${label}`,
      save: "Save children",
      saving: "Saving…",
      saved: (name: string, added: number, left: number) =>
        added === 0 && left === 0
          ? `No change to ${name}.`
          : `${name}: ${[added > 0 ? `${added} joined` : "", left > 0 ? `${left} left` : ""].filter(Boolean).join(", ")}.`,
      notNow: "Only for a group in the current session.",
    },

    /** Teachers on a group, and assigning one. */
    teachers: {
      none: "No teacher yet",
      since: (on: string) => `from ${on}`,
      /** A teacher whose last day is set and still ahead, or today (#400). */
      until: (from: string, to: string) => `from ${from} until ${to}`,
      between: (from: string, to: string) => `${from} to ${to}`,
      assign: "Assign teacher",
      assignAria: (what: string) => `Assign teacher to ${what}`,
      assignHeading: (what: string) => `Assign teacher to ${what}`,
      assignConfirm: "Assign",
      assigning: "Assigning…",
      assigned: (name: string, what: string) => `${name} teaches ${what}.`,
      end: "Ends on",
      endAria: (name: string, what: string) => `End ${name}'s teaching of ${what}`,
      endConfirm: "End it",
      ending: "Ending…",
      ended: (name: string, on: string) => `${name}'s assignment ended on ${on}.`,
      /** The same, said of a last day still ahead, or today (#400). */
      ends: (name: string, on: string) => `${name}'s assignment ends on ${on}.`,
      earlier: (n: number) => `Earlier (${n})`,
      fields: {
        staff: "Teacher",
        chooseStaff: "Choose one",
        from: "From",
        endsOn: "Ends on",
      },
    },

    errors: {
      staffRequired: "Choose the teacher.",
      staffGone: "That person is no longer on your staff. Reload the page.",
      fromRequired: "Give the date it starts.",
      badDate: "Give the date as a full date.",
      endsBeforeStarts: "It cannot end before it started.",
      alreadyTeaches: "They already teach this group.",
      assignmentGone: "That assignment is no longer there. Reload the page.",
      // An end moves a last day earlier, never later (#647).
      alreadyEnds: (day: string) => `It already ends on ${day}. To end it sooner, choose an earlier day.`,
      subjectRequired: "Choose the subject.",
      subjectGone: "That subject is no longer offered. Reload the page.",
      nameRequired: "Give the group a name.",
      nameTooLong: `Keep the name to ${FIELD_LIMITS.groupName} characters.`,
      sectionsRequired: `Choose at least one ${t.Section}.`,
      sectionGone: `That ${t.Section} is no longer there, or is in another session. Reload the page.`,
      sectionAlreadyIn: `That ${t.Section} is already part of the group.`,
      /** #188: teaching Classes together is designed for later. */
      oneClass: `A group's ${t.Sections} all come from one ${t.Class}. Teaching ${t.Classes} together is not set up in Rahat yet.`,
      groupGone: "That group is no longer there. Reload the page.",
      groupClosed: "That group has closed, so it cannot be given a teacher.",
      childrenClosed: "That group has closed, so its children can no longer change.",
      fillsItself: `A group for a subject taught to the whole ${t.Section} takes every child of its ${t.Section} by itself.`,
      sessionOver: "That group's session is over, so its children can no longer change.",
      childrenTooMany: "Tick at most 1,000 children at a time.",
      childNotPlaced: `A child ticked is no longer in one of the group's ${t.Sections}. Reload the page.`,
      childExempt: "A child ticked is excused from this subject, so can't join its group. Untick them, or end the exemption first.",
      childHasMarks: "A child unticked has a mark in this group from today on, so can't leave it. Keep them ticked.",
      /** #1020: a closing would leave a child's mark on a day they are no longer in the group. */
      closeHasMarks:
        "A child has a mark in a test of this group dated after today, so the group can't close yet. Ask the teacher to correct the test's date or the mark first.",
      sessionGone: "That session no longer exists.",
    },
  };
}
