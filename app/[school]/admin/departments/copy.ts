/**
 * The words of School set-up › Departments (docs/departments.md, "The
 * Departments page"): the school's work departments, who is in each with
 * their dates, the head, the named jobs, switching a department on and off
 * with where its work goes, and the subject departments that fill
 * themselves. The actions in app/actions/setup-departments.ts return these
 * too, so a refusal reads the same wherever it is shown.
 *
 * Nothing here promises what is not built yet. Being in a department lets a
 * person read the messages sent to it (D4), and since D5 being in Finance,
 * Medical, Transport or Library also lets them see and record every employee's
 * salary, every child's health information, or the school's buses with every
 * child's stop, unless the admin unticks it for them
 * (department_access_code()). Everyone in the Office admits children and
 * records a child leaving, with no box to untick (Harsh, 26 December 2026,
 * migration 20261226120000). The page says these, and nothing more.
 *
 * Plain apostrophes, sentence case, no exclamation marks.
 */

import {
  DEPARTMENT_JOB_MAX,
  DEPARTMENT_NAME_MAX,
  DEPARTMENT_PURPOSE_MAX,
  accessHasTick,
  officeInWords,
  OFFICE_STOP_TOO,
  keptOutWords,
  oneOperationsWords,
  officeStartingSentence,
  type DepartmentAccessCode,
  type TickedAccessCode,
  usesModuleWords,
} from "@/lib/school/departments";
import { DEFAULT_TERMS, type Terms } from "@/lib/terms";

export type DepartmentsCopy = ReturnType<typeof departmentsCopy>;

/** What a department's access lets a person do, in the middle of a sentence ("…lets Ms Kapoor see and record every employee's salary"). */
const ACCESS_LETS: Record<DepartmentAccessCode, string> = {
  "pay.manage": "see and record every employee's salary",
  "health.manage": "see and record every child's health information",
  "pupils.admit": "admit children, record a child leaving and do the rest of the office's work for every child",
  "transport.manage": "look after the school's buses and see every child's stop",
  "library.manage": "keep the library: give, renew and take back its books",
};

/**
 * What has to happen before a place in the department lets anyone do that:
 * the department switched on, and for Transport and Library the school using
 * Rahat's transport or library. Null when nothing has to. Said ahead of time, so nobody comes
 * to see every child's stop without the admin having been told.
 */
const accessAwaits = (department: string, code: DepartmentAccessCode, isOn: boolean, waits: boolean): string | null => {
  const first = [...(isOn ? [] : [`${department} is switched on`]), ...(waits ? [usesModuleWords(code)] : [])];
  return first.length === 0 ? null : `Once ${first.join(" and ")}, being in ${isOn ? department : "it"} lets`;
};

/** The same access, named as a thing, for a member's row and its checkbox. */
const ACCESS_THING: Record<TickedAccessCode, string> = {
  "pay.manage": "salaries",
  "health.manage": "health information",
  "transport.manage": "bus lists",
  "library.manage": "library books",
};

/** The words of the page, in the school's words for Class and Section (lib/terms.ts). */
export function departmentsCopy(t: Terms = DEFAULT_TERMS) {
  return {
    title: "Departments",
    intro:
      "The teams your school runs by: Finance, the Office, Medical, and any of your own. Put people in each, name a head if you like, and give a named job, such as Payslips in Finance, to whoever does it. A department that is switched on always has someone in it who can sign in.",

    work: {
      heading: "Work departments",
      listLabel: "Your school's work departments",
      on: "On",
      off: "Off",
      /** Under an off department: who takes its work meanwhile. */
      workGoesTo: (department: string) => `Its work goes to ${department}`,
      /** On the Office's own card, in the name the school gave it. */
      officeNote: (office: string) => `${officeStartingSentence(office)} is always on.`,
      /**
       * What being in a switched-on department lets a person read (#932):
       * the messages sent to it on Messages, families' too for the Office,
       * which the admin reads in every department.
       */
      reads: (department: string, office: boolean) =>
        office
          ? `Everyone in ${officeInWords(department)} reads the messages sent to the office, families' messages included. The admin reads them too.`
          : `Everyone in ${department} reads the messages sent to ${department}. The admin reads them too.`,
      /**
       * What being in a department that carries access lets a person do (D5),
       * after the line on its messages: on a switched-on department as it is
       * today, and on one that is off, or whose access waits for the school
       * to use Rahat's transport or library, as what that brings. A row says when the
       * Staff page took it away, which wins over the department.
       * The Office's work comes with being in it, whatever the Staff page took
       * away, so its line says how to stop someone.
       */
      access: (department: string, code: DepartmentAccessCode, isOn: boolean, waits: boolean) =>
        !accessHasTick(code)
          ? `Everyone in ${officeInWords(department)} can ${ACCESS_LETS[code]}. To stop someone, end their place in it. ${OFFICE_STOP_TOO}`
          : `${accessAwaits(department, code, isOn, waits) ?? `Being in ${department} also lets`} a person ${ACCESS_LETS[code]}, unless you untick it for them below.`,
      noMembers: "Nobody is in it yet.",
      membersLabel: (department: string) => `Who is in ${department}`,
      earlier: (n: number) => `Earlier (${n})`,
    },

    member: {
      head: "Head",
      headFrom: (day: string) => `head from ${day}`,
      headUntil: (day: string) => `head until ${day}`,
      since: (day: string) => `since ${day}`,
      from: (day: string) => `from ${day}`,
      until: (from: string, to: string) => `${from} to ${to}`,
      between: (from: string, to: string) => `${from} to ${to}`,
      /** The person's last day at the school ends their place on it (staff_left_ends_departments). */
      leaves: (day: string) => `last day at the school ${day}`,
      joins: (day: string) => `joins the school ${day}`,
      noSignIn: "no sign-in",
      /** In its place for a driver or a marshal (docs/transport.md). */
      ownBus: "own bus only",
      makeHead: "Make head",
      makeHeadAria: (name: string, department: string) => `Make ${name} the head of ${department}`,
      notHead: "Remove head",
      notHeadAria: (name: string, department: string) => `${name} is no longer the head of ${department}`,
      headSet: (name: string, department: string) => `${name} is now the head of ${department}.`,
      headCleared: (name: string, department: string) => `${name} is no longer the head of ${department}.`,
      end: "Ends on",
      endAria: (name: string, department: string) => `End ${name}'s place in ${department}`,
      endsOn: "Last day",
      endConfirm: "End it",
      ending: "Ending…",
      ended: (name: string, department: string, day: string) => `${name} left ${department} on ${day}.`,
      ends: (name: string, department: string, day: string) => `${name} leaves ${department} after ${day}.`,
      remove: "Remove",
      removeAria: (name: string, department: string) => `Remove ${name} from ${department}`,
      removeWhat: (name: string, department: string) => `${name} from ${department}`,
      removeNote: "Use this for someone put in by mistake: their place is taken off as if it was never there.",
      removed: (name: string, department: string) => `${name} removed from ${department}.`,
      /** The checkbox for the access a place carries (D5): ticked while it does. */
      access: (code: TickedAccessCode) => `Sees ${ACCESS_THING[code]}`,
      accessAria: (name: string, department: string, code: TickedAccessCode) =>
        `${name} sees ${ACCESS_THING[code]} through ${department}`,
      /** In the row's facts, once the admin has unticked it. */
      noAccess: (department: string, code: TickedAccessCode) => `no ${ACCESS_THING[code]} through ${department}`,
      /** In the row's facts, when the Staff page took the same access away from them, which wins over the department. */
      accessTaken: (code: TickedAccessCode) => `${ACCESS_THING[code]} taken away on their Staff page`,
      /** Once the box is ticked or unticked; before the school uses Rahat's transport or library, what they will see from then. */
      accessOn: (name: string, department: string, code: TickedAccessCode, waits: boolean) =>
        waits
          ? `${name} will see ${ACCESS_THING[code]} through ${department} once ${usesModuleWords(code)}.`
          : `${name} sees ${ACCESS_THING[code]} through ${department} again.`,
      accessOff: (name: string, department: string, code: TickedAccessCode, waits: boolean) =>
        waits
          ? `${name} won't see ${ACCESS_THING[code]} through ${department} once ${usesModuleWords(code)}. They still get its work.`
          : `${name} no longer sees ${ACCESS_THING[code]} through ${department}. They still get its work.`,
    },

    add: {
      heading: "Add person",
      /** Read aloud with the department's name, since each card has its own form. */
      headingFor: (department: string) => `Put someone in ${department}`,
      person: "Person",
      from: "From",
      button: "Put in",
      adding: "Putting in…",
      added: (name: string, department: string) => `${name} is in ${department}.`,
      /** Under the picker of the Office, Finance, HR and IT, when it leaves someone out (keptOutByKind()). */
      keptOut: (department: string, office: boolean) =>
        office ? `Teachers aren't listed, because a teacher can't be in ${officeInWords(department)}.` : `Teachers and the admin aren't listed, because they can't be in ${department}.`,
      /** Under it, when the person chosen is in another of the four on the day chosen. */
      inAnother: (name: string, other: { name: string; key: string; from: string; to: string | null }, today: string) =>
        oneOperationsWords(name, other, other.from > today ? other.from : null, other.to),
      noStaff: "Add your staff on the Staff page first.",
      /** Under the picker when the person chosen cannot sign in (#901). */
      noSignInNote: (name: string, department: string, ownBus = false) =>
        `${name} ${ownBus ? "signs in to their own bus only" : "can't sign in to Rahat"}, so they won't see ${department}'s work, and ${department} needs someone in it who can sign in as well.`,
      /**
       * Under the picker, before the tap, for a department that carries
       * access (D5): what putting this person in it lets them see.
       */
      accessNote: (name: string, department: string, code: DepartmentAccessCode, isOn: boolean, waits: boolean) =>
        `${accessAwaits(department, code, isOn, waits) ?? `Joining ${accessHasTick(code) ? department : officeInWords(department)} lets`} ${name} ${ACCESS_LETS[code]}.`,
      /** The same, for someone the Staff page took that access away from, which wins over the department. */
      accessTakenNote: (name: string, department: string, code: TickedAccessCode) =>
        `Joining ${department} won't let ${name} ${ACCESS_LETS[code]}: that was taken away on their Staff page.`,
    },

    switching: {
      switchOn: "Switch on",
      switchOnAria: (department: string) => `Switch ${department} on`,
      switchingOn: "Switching on…",
      switchedOn: (department: string) => `${department} is on.`,
      /** Why Switch on is not offered yet. */
      needsSomeone: "Put someone in it to switch it on.",
      /** Only people who can't sign in are in it (#901). */
      needsSignIn: "Put someone in it who can sign in to switch it on.",
      gap: (day: string) => `Nobody is in it from ${day}: to switch it on, put someone in it for that day.`,
      /** The same, when someone in it can't sign in and so does not count for a day (#901). */
      gapSignIn: (day: string) => `Nobody who can sign in is in it from ${day}: to switch it on, put someone in it for that day who can sign in.`,
      switchOff: "Switch off",
      switchOffAria: (department: string) => `Switch ${department} off`,
      offHeading: (department: string) => `Switch ${department} off`,
      offIntro: "Say which department takes its work while it is off.",
      workGoes: "Handled by",
      offConfirm: "Switch off",
      switchingOff: "Switching off…",
      switchedOff: (department: string, to: string) => `${department} is off. Its work goes to ${to}.`,
      sendElsewhere: "Redirect work",
      sendElsewhereAria: (department: string) => `Change where the work of ${department} goes`,
      sendConfirm: "Save",
      sent: (department: string, to: string) => `The work of ${department} goes to ${to}.`,
      noneOn: "No other department is on to take its work.",
      /** Where its work goes, in a sentence: "the Office", or the name the school gave the Office. */
      office: (office: string) => officeInWords(office),
    },

    rename: {
      button: "Rename",
      buttonAria: (department: string) => `Rename ${department} or change what it is for`,
      name: "Name",
      purpose: "Purpose",
      save: "Save",
      saving: "Saving…",
      saved: (department: string) => `${department} saved.`,
    },

    newDepartment: {
      heading: "Add department",
      intro: "A department of your own starts off. Put someone in it, then switch it on.",
      name: "Name",
      purpose: "Purpose",
      button: "Add",
      adding: "Adding…",
      added: (department: string) => `${department} added. Put someone in it, then switch it on.`,
    },

    jobs: {
      heading: "Named jobs",
      intro: "A named job says who in the department does what. Rahat's own, such as Payslips, keep their name whatever you call them.",
      summary: (n: number) => (n === 0 ? "Named jobs" : n === 1 ? "Named jobs (1)" : `Named jobs (${n})`),
      none: "No named jobs yet.",
      rahat: "Rahat's own",
      nobody: "nobody holds it",
      give: "Give job",
      giveAria: (name: string) => `Give ${name} a named job`,
      giveChoose: "Choose job",
      given: (name: string, job: string) => `${name} now holds ${job}.`,
      /** Given to a place that begins later: they hold it from that day (jobHoldersOn). */
      givenFrom: (name: string, job: string, day: string) => `${name} will hold ${job} from ${day}.`,
      takeBack: "Take back",
      takeBackAria: (name: string, job: string) => `Take ${job} back from ${name}`,
      takenBack: (name: string, job: string) => `${job} taken back from ${name}.`,
      addLabel: "New job",
      add: "Add",
      adding: "Adding…",
      added: (job: string) => `${job} added.`,
      rename: "Rename",
      renameAria: (job: string) => `Rename ${job}`,
      renamed: (job: string) => `${job} saved.`,
      retire: "Stop using",
      retireAria: (job: string) => `Stop using ${job}`,
      retireQuestion: (job: string) => `Stop using ${job}? Whoever holds it no longer does.`,
      retireConfirm: "Stop using",
      retiring: "Stopping…",
      retired: (job: string) => `${job} is no longer used.`,
    },

    subjects: {
      heading: "Subject departments",
      intro: `A subject department fills itself: whoever teaches the subject this session, in any ${t.Section}, is in it, and whoever holds "Head of department" for the subject is its head. Change who teaches what, or give Head of department on the Staff page.`,
      none: "No subject is taught yet this session.",
      listLabel: "Subject departments",
      head: (names: readonly string[]) => (names.length === 1 ? `Head: ${names[0]}` : `Heads: ${names.join(", ")}`),
      noHead: "No Head of department",
      members: (names: string) => `Teaching it: ${names}`,
      nobodyElse: "Nobody else teaches it this session.",
      teaching: "Open Who teaches what",
      staffPage: "Staff",
    },

    errors: {
      nameMissing: "Give the department a name.",
      nameTooLong: `A department's name is at most ${DEPARTMENT_NAME_MAX} characters.`,
      purposeTooLong: `Purpose is at most ${DEPARTMENT_PURPOSE_MAX} characters.`,
      nameTaken: "Your school already has a department with that name.",
      jobMissing: "Give the job a name.",
      jobTooLong: `A job's name is at most ${DEPARTMENT_JOB_MAX} characters.`,
      jobTaken: "The department already has a job with that name.",
      jobHeld: "They already hold that job.",
      jobRahat: "Rahat's own jobs stay in use: Rahat sends their work to whoever holds them.",
      jobElsewhere: "A named job is held by someone in its own department, while the job is in use.",
      badDate: "Give the date as a full date.",
      gone: "That's no longer there. Reload the page.",
      personGone: "That person is no longer on your staff. Reload the page.",
      /**
       * department_would_be_empty, on this page: the words of the Staff page,
       * with this page's way through. Only someone who can sign in keeps a
       * department staffed (#901), so the words say so.
       */
      wouldBeEmpty: (department: string | null, from: string | null) =>
        department
          ? `${department} would have nobody in it who can sign in${from ? ` from ${from}` : ""}. A department that is switched on always has someone in it who can: put someone else in ${department} first, or switch it off.`
          : "A department would be left with nobody in it who can sign in. A department that is switched on always has someone in it who can: put someone else in it first.",
      /** The same for the Office, in the name the school gave it. */
      officeWouldBeEmpty: (office: string | null, from: string | null) =>
        `${officeStartingSentence(office)} would have nobody in it who can sign in${from ? ` from ${from}` : ""}. ${officeStartingSentence(office)} is always on and always has someone in it who can: put someone else in it first.`,
      needsMember: (department: string | null, from: string | null) =>
        `${department ?? "This department"} would have nobody in it who can sign in${from ? ` from ${from}` : ""}. Put in someone who can sign in for every day ahead, then switch it on.`,
      officeStaysOn: (office: string | null) => `${officeStartingSentence(office)} is always on.`,
      workGoesWhere: "Choose a department that is on to take its work.",
      takesWork: "Another department's work comes here while that one is off. Send that work elsewhere first.",
      memberLeft: "Their last day at the school is before that day.",
      memberTwice: "They are already in this department on those days.",
      /** One operations department for each person (Harsh, 26 December 2026). */
      notForTeacher: keptOutWords("teacher"),
      notForAdmin: keptOutWords("admin"),
      oneOfOperations: (other: string | null, key: string | null, begins: string | null, until: string | null) =>
        oneOperationsWords("They", { name: other, key }, begins, until),
      headTaken: "Someone else is its head on those days. Press \"Remove head\" on them first.",
      placeEnded: "Their place in it has ended, so they can't be its head.",
      startedAlready: "Their place began before today, so it stays on record: end it instead.",
      endBeforeStart: "The last day can't be before their place began.",
      notAnOption: "That isn't one of the choices.",
      noAccess: "Being in this department carries no access to untick.",
      /** The Office's work is not ticked person by person (Harsh, 26 December 2026). */
      officeNoTick: (office: string) => `Everyone in ${officeInWords(office)} does its work, so there is nothing to untick. To stop someone, end their place in it. ${OFFICE_STOP_TOO}`,
    },
  };
}
