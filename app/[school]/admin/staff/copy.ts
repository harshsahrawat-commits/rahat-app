/**
 * The words of the Staff page of School set-up: the school's staff, their
 * designations, and the school's own kinds of account (docs/staff-kinds.md).
 * The actions in app/actions/setup-staff.ts and setup-kinds.ts return these
 * too, so a refusal reads the same wherever it is shown.
 *
 * "Kind of account" is the phrase on screen (its field label is shortened to
 * "Account kind"); "role" never appears, because
 * a school's Head of Department is a responsibility, not a kind of account
 * (docs/school-architecture.md, part 7).
 */

import { officeAdmitsWords, officeOutweighsWords, officeStartingSentence } from "@/lib/school/departments";
import type { Terms } from "@/lib/terms";
import { HAND_ON_OPEN } from "@/lib/staff-page/hand-on";
import { FIELD_LIMITS } from "@/lib/text-input";

export type StaffCopy = ReturnType<typeof staffCopy>;

/**
 * A paper's title inside a sentence, after a name ("Aarav Kumar's transfer
 * certificate"): its first letter in lower case when the title is written in
 * sentence case. A title with any other capital ("CBSE registration",
 * "Kendriya Vidyalaya transfer form", "Transfer certificate for Class 8") may
 * hold a name or a short form, so it keeps its letters as typed.
 */
function paperWords(title: string): string {
  const typed = String(title);
  const sentenceCase = /^[A-Z][a-z]/.test(typed) && typed.slice(1) === typed.slice(1).toLowerCase();
  return sentenceCase ? typed.charAt(0).toLowerCase() + typed.slice(1) : typed;
}

/**
 * A paper about someone, named in a sentence. Rahat's own titles already end
 * with that person's name ("Transfer certificate, Aarav Kumar" from Issue and
 * from a family's request, "Relieving letter: Ms Iyer" from
 * relievingLetterTitle()), so the name comes off the end and stands in front
 * once: "Aarav Kumar's transfer certificate". A title that holds the name
 * anywhere else, and a paper about nobody, is named by its title in quotes.
 */
function paperName(title: string, about: string | null): string {
  const typed = String(title).trim();
  if (!about) return `"${typed}"`;
  const name = String(about).trim();
  const lower = typed.toLowerCase();
  const who = name.toLowerCase();
  for (const joint of [", ", ": "]) {
    if (lower.endsWith(`${joint}${who}`)) {
      const rest = typed.slice(0, typed.length - joint.length - name.length).trim();
      if (rest) return `${name}'s ${paperWords(rest)}`;
    }
  }
  return lower.includes(who) ? `"${typed}"` : `${name}'s ${paperWords(typed)}`;
}

export function staffCopy(t: Terms) {
  return {
    /** The school's words, for sentences built outside this file (the permission catalogue). */
    terms: t,
    title: "Staff",
    intro: `Everyone who works at your school, the kinds of account and post titles they hold, who is Class teacher of each ${t.Section} and who holds your school's other responsibilities: open a tile to work in it. Who teaches what has its own page.`,

    /**
     * The Staff page's tiles, one for each part (Harsh, 13 December 2026,
     * answer a): the part's name, a number when it has one, a line under it,
     * and Open, which leads to the part's own page.
     */
    tiles: {
      open: "Open",
      openAria: (label: string) => `Open ${label}`,
      back: "Staff",
      add: { line: "Choose their kind of account, then their post title, then what they do." },
      staff: {
        line: (n: number) => (n === 1 ? "person on your staff" : "people on your staff"),
        none: "No staff yet.",
        leaving: (n: number) => (n === 1 ? "1 with a last day ahead" : `${n} with a last day ahead`),
      },
      kinds: { line: (n: number) => (n === 1 ? "kind of account in use" : "kinds of account in use") },
      titles: { line: (n: number) => (n === 1 ? "post title in use" : "post titles in use") },
      classTeachers: {
        count: (have: number, all: number) => `${have} of ${all}`,
        line: (session: string) => `${t.Sections} have a Class teacher in ${session}`,
        noSession: "Class teachers are set for each academic session. Add your session first.",
        noSections: (session: string) => `No ${t.Sections} in ${session} yet.`,
      },
      responsibilities: {
        line: (n: number) => (n === 1 ? "responsibility given" : "responsibilities given"),
        none: "None given yet.",
      },
    },

    list: {
      heading: "Your staff",
      empty: "No staff yet. Add the people who work at your school under Add person on the Staff page; each gets a kind of account that says what they can do in Rahat.",
      add: "Add staff",
      adding: "Adding…",
      added: (name: string, signIn: "created" | "existing" | "none" | "later", emailed: boolean) =>
        signIn === "none"
          ? `Added ${name}. This kind of account has no sign-in.`
          : signIn === "later"
            ? `Added ${name}. They can sign in once you add their email address, under Edit.`
          : signIn === "existing"
            ? `Added ${name}. They already had a Rahat sign-in; it now works for your school${emailed ? ", and we have emailed them" : ""}.`
            : `Added ${name}. Their sign-in is ready${emailed ? ", and we have emailed them how to sign in" : "; tell them to sign in with their email address"}.`,
      noSignIn: "No sign-in",
      signInReady: "Sign-in ready",
      /** What a save under Edit did to a driver's or a marshal's sign-in, after "Saved Ramesh Test." */
      busSignIn: (how: "created" | "existing" | "taken", emailed: boolean) =>
        how === "taken"
          ? "They can no longer sign in to their bus."
          : how === "existing"
            ? `They already had a Rahat sign-in; it now opens their bus${emailed ? ", and we have emailed them" : ""}.`
            : `Their sign-in is ready${emailed ? ", and we have emailed them how to sign in" : "; tell them to sign in with their email address"}.`,
      editAria: (name: string) => `Edit ${name}`,
      editHeading: (name: string) => `Change ${name}`,
      left: (on: string) => `Left ${on}`,
      /** A last day still ahead, or today: they have not left yet (#1385). */
      lastDay: (on: string) => `Last day ${on}`,
      joined: (on: string) => `Joined ${on}`,
      edit: "Edit",
      save: "Save",
      saving: "Saving…",
      saved: (name: string) => `Saved ${name}.`,
      cancel: "Cancel",
      remove: "Remove",
      removeAria: (name: string) => `Remove ${name}`,
      removeWhat: (name: string) => `${name} from your school's staff`,
      removeNote: "Their sign-in stops working for your school at once. Nothing else is deleted.",
      removed: (name: string) => `Removed ${name}.`,
      // On the Staff list after a removal from the person's own page, whose name the list no longer has (#900).
      removedSomeone: "Removed.",
      signOut: "Sign out",
      signOutAria: (name: string) => `Sign out ${name} from all their devices`,
      signOutQuestion: (name: string) =>
        `Sign ${name} out everywhere? They will need a new code to sign in again. Use this for a lost phone or a person who has left.`,
      signOutConfirm: "Sign out",
      signingOut: "Signing out…",
      signedOut: (name: string, n: number) =>
        n === 0 ? `${name} was not signed in anywhere.` : `Signed ${name} out of ${n === 1 ? "one device" : `${n} devices`}.`,
    },

    fields: {
      name: "Full name",
      email: "Email address",
      emailHint: "Their sign-in. A six-digit code is emailed to it; there is no password.",
      /** The same box for a driver or a marshal, whose address the school may not have yet. */
      busEmailHint: "Their sign-in, which opens their own bus only. A six-digit code is emailed to it. You can add it later.",
      /** And under Edit, once they have one. */
      busEmailHeldHint: "Their sign-in, which opens their own bus only. Empty the box to take it away.",
      kind: "Account kind",
      kindHint: "What they can do in Rahat. Change the kinds, or add your own, below.",
      designation: "Post title",
      designationHint: "From your school's list of post titles.",
      noDesignation: "None",
      joinedOn: "Joined on",
      leftOn: "Left on",
      /** Under "Left on" when saving it ends what they hold: a day set, or moved earlier (#323). */
      leftEnds: "Their teaching, their responsibilities, Class teacher included, and their places in departments end on this day.",
      /** Under "Left on" when saving it gives back what an earlier last day ended: a day moved later, or cleared (#921). */
      leftBack: "What their last day ended comes back, up to the new day, unless it was changed since or someone else holds it now.",
      noLastDay: "No last day",
      optional: "Optional",
    },

    /** Adding a person in one flow: kind, then post title, then what they do (#225). */
    add: {
      heading: "Add person",
      intro: "Choose their kind of account, then their post title, then what they do. You can change any of it later on their page.",
      kindHint: "What they can do in Rahat.",
      titleHint: "The post titles of this kind, and your own.",
      noTitle: "None",
      whatTheyDo: "What they do",
      from: "From",
      fromHint: "Their teaching and responsibilities start on this day.",
      teaches: "Teaches",
      teachesHint: (title: string | null) =>
        title
          ? `Each subject they teach, with its ${t.Class} and ${t.Sections}. The ${t.Classes} a ${title} usually teaches come first; any ${t.Class} can be chosen.`
          : `Each subject they teach, with its ${t.Class} and ${t.Sections}.`,
      usualClasses: `Usual ${t.Classes}`,
      otherClasses: `Other ${t.Classes}`,
      subject: "Subject",
      chooseSubject: "Choose subject",
      chooseResponsibility: "Choose responsibility",
      klass: t.Class,
      chooseClass: `Choose ${t.Class}`,
      sections: t.Sections,
      noSubjects: `No subjects are taught to the whole ${t.Section} in this ${t.Class} yet. Set them in Subjects.`,
      noGroup: (section: string) => `${section} has no group for this subject yet`,
      addSubject: "Add subject",
      removeSubject: "Remove",
      removeSubjectAria: (n: number) => `Remove subject ${n}`,
      classTeacher: `Class teacher of`,
      classTeacherHint: `A ${t.Section} has one Class teacher at a time. One that already has one is shown with their name.`,
      noClassTeacher: "Not a Class teacher",
      hasClassTeacher: (section: string, name: string) => `${section}, Class teacher: ${name}`,
      classTeacherOf: (section: string) => `Class teacher of ${section}`,
      leads: "Leads",
      leadsHint: `The part of the school they lead. Someone who leads some ${t.Classes} sees what the principal sees, for those ${t.Classes} only.`,
      /**
       * The line above the Classes for a responsibility given for some
       * Classes, one true line for each (#1384): only "In charge of a part of
       * the school" lets someone see what the principal sees. Keyed by the
       * responsibility's fixed code (lib/school/presets.ts); a school's own
       * responsibility takes the plain line.
       */
      classesHint: (code: string): string =>
        ({
          in_charge: `The part of the school they lead. Someone who leads some ${t.Classes} sees what the principal sees, for those ${t.Classes} only.`,
          arrangement_in_charge: `They arrange substitutions for the teachers of these ${t.Classes}.`,
          leave_approver: `They approve the leave of the staff who work in these ${t.Classes}.`,
          timetable_in_charge: `They enter the timetable of these ${t.Classes}.`,
          section_allotment: `They place the children of these ${t.Classes} in their ${t.Sections}.`,
        })[code] ?? `The ${t.Classes} this responsibility is for.`,
      wholeSchool: "The whole school",
      someClasses: `Some ${t.Classes}`,
      chooseClasses: `Choose the ${t.Classes} they lead.`,
      /** The chips' name for a responsibility given for some Classes, which may lead nothing (#1384). */
      chooseSomeClasses: `Choose the ${t.Classes}.`,
      /**
       * A Leave approver may hold departments beside Classes (audit F-059,
       * Harsh, 5 December 2026): one for the teachers, one for Finance.
       */
      departmentsHint: "They approve the leave of the staff in these departments.",
      chooseDepartments: "Choose the departments.",
      /** Under both chip groups: ticking neither is the whole school, as before. */
      leaveWholeSchool: `Choose no ${t.Classes} and no departments for the whole school.`,
      duties: "Responsibilities",
      dutiesHint: "Responsibilities this kind usually holds. Each is recorded with today's date unless you change From.",
      dutySubject: (label: string) => `${label}: subject`,
      nothingMore: "Their post title is all Rahat needs for now.",
      noSession: `There is no current session yet, so teaching and Class teachers can be recorded once you set one up.`,
      adding: "Adding…",
      done: (recorded: number) =>
        recorded === 0 ? "" : `Recorded ${recorded} ${recorded === 1 ? "thing" : "things"} they do.`,
      missed: (items: string) => `Not recorded: ${items}. Add these on their page.`,
      open: (name: string) => `${name}'s page`,
    },
    /** A person's page: everything about one member of staff. */
    person: {
      back: "Your staff",
      tabTitle: (name: string) => `${name} — Staff — Rahat`,
      details: "Details",
      teaching: "Teaches",
      teachingNone: "Teaches nothing at the moment.",
      teachingEarlier: (n: number) => `Earlier (${n})`,
      addTeaching: "Add teaching",
      classTeacher: "Class teacher",
      classTeacherNone: `Not Class teacher of a ${t.Section} at the moment.`,
      makeClassTeacher: "Make Class teacher",
      responsibilities: "Responsibilities",
      responsibilitiesNone: "No other responsibilities at the moment.",
      addResponsibility: "Add responsibility",
      wholeSchool: "the whole school",
      leadsClasses: (classes: string) => `leads ${classes}`,
      from: (day: string) => `from ${day}`,
      fromTo: (from: string, to: string) => `${from} to ${to}`,
      endsOn: "Ends on",
      endIt: "End it",
      ending: "Ending…",
      /** Said after setting a last day: "Ends on" for today or a day still ahead (#400). */
      endedOn: (day: string, ahead = false) => (ahead ? `Ends on ${day}.` : `Ended on ${day}.`),
      /** An open row whose last day is set, today or ahead (#400). */
      until: (from: string, to: string) => `from ${from} until ${to}`,
      endTeachingAria: (what: string) => `End teaching ${what}`,
      endResponsibilityAria: (what: string) => `End ${what}`,
      notFound: "That member of staff isn't on your school's staff.",
      summaryTeaches: (what: string) => `Teaches ${what}`,
    },
    /** Abilities for one person, beyond their kind (#64, #225). */
    abilities: {
      heading: "Abilities for this person",
      intro: `Beyond what their kind of account gives, give this person an ability, or take one away that their kind gives, for the whole school, some ${t.Classes} or one ${t.Section}.`,
      none: "None: they can do what their kind of account gives.",
      given: "Given",
      takenAway: "Taken away",
      /** Beside a take-away of "admit children" that their place in the Office outweighs. */
      outweighed: (office: string) => officeOutweighsWords(office),
      give: "Give ability",
      take: "Take away",
      ability: "Ability",
      chooseAbilityOption: "Choose ability",
      where: "Where",
      wholeSchool: "The whole school",
      someClasses: `Some ${t.Classes}`,
      oneSection: `One ${t.Section}`,
      section: t.Section,
      chooseSection: `Choose ${t.Section}`,
      record: "Record it",
      recording: "Recording…",
      recorded: "Recorded.",
      line: (verb: string, what: string, where: string) => `${verb}: ${what}, ${where}`,
      inClasses: (classes: string) => `in ${classes}`,
      /** `year`: the session of a Section that isn't this one's, "in 3-A of 2026-27". */
      inSection: (section: string, year?: string | null) => (year ? `in ${section} of ${year}` : `in ${section}`),
      endedWith: (year: string) => `ended with ${year}`,
      schoolWide: "across the school",
      endAria: (what: string) => `End the ability ${what}`,
      errors: {
        chooseAbility: "Choose the ability.",
        chooseWhere: "Choose where it applies.",
        wholeSchoolOnly: "This ability is for the whole school, never some of it.",
        chooseClasses: `Choose at least one ${t.Class}.`,
        chooseSection: `Choose the ${t.Section}.`,
        notForAdmin: "The Admin's account does what the Admin kind gives; abilities are for other staff.",
        noSignIn: "This person never signs in, so there is nothing to give or take away.",
        ownBusOnly: "A driver or a marshal signs in to their own bus only, so there is nothing to give or take away.",
        alreadyEnded: "That ability has already ended. Reload the page.",
        sectionYearOver: `That ${t.Section}'s year is over. Reload the page and choose one of this year's.`,
        invalid: "That ability, or where it applies, isn't one Rahat can record.",
        /** Taking "admit children" from someone in the Office, where everyone does it (officeAdmitsWords). */
        inOffice: (office: string) => officeAdmitsWords("This person", office),
      },
    },
    designations: {
      heading: "Post titles",
      intro: "Your school's post titles, under the kind of account each belongs to. Every school starts with the usual ones in CBSE schools: rename any, stop using any, or add your own. A title says what the post is; the kind of account says what the person can do in Rahat.",
      untied: "Your titles",
      usually: (classes: string) => `Usually ${classes}`,
      add: "Add title",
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
      removeWhat: (name: string) => `the post title ${name}`,
      removeNote: "Only a post title nobody holds can be removed.",
      removed: (name: string) => `Removed ${name}.`,
      archive: "Stop using",
      archived: (name: string) => `${name} is no longer offered for new staff.`,
      restore: "Use again",
      restored: (name: string) => `${name} is offered again.`,
      archivedHeading: "No longer used",
    },

    kinds: {
      heading: "Kinds of account",
      intro:
        "Your school's kinds of account: what each is for, and what it can do in Rahat. Rahat starts every school with these. Change any kind's ticks and put Rahat's back with one button, rename them, retire them, or add your own. A person's own page can give them more, or take something away.",
      builtIn: "Rahat default",
      noSignIn: "No sign-in",
      /** In its place on Driver and Marshal. */
      ownBus: "Own bus only",
      retired: "Retired",
      holders: (n: number) => (n === 0 ? "Nobody on it" : n === 1 ? "1 person on it" : `${n} people on it`),
      version: (v: number) => `Version ${v}`,
      /** The heading over a kind's ticks on its card. */
      ticked: "What this kind can do",
      /** The legend over the tick boxes, when adding or changing a kind. */
      canDo: "Tick what this kind can do",
      nothing: "Nothing in Rahat: on the school's record only.",
      /** In its place on Driver and Marshal (Harsh, 22 December 2026). */
      ownBusLine: "See the bus they are on that day: its route, its stops and the children who ride it. Nothing else of the school opens for them.",
      noneTicked: "Nothing ticked: they find any child by name, and nothing more.",
      /**
       * The Admin kind's card, in place of ticks: the admin reads every record
       * by being the admin (the owner, 3 October 2026), does what the staff who
       * admit children do, keeps every child's record, takes registers,
       * sends notices, issues report cards and looks after salaries (the
       * owner, 21 November 2026; #1025, #1051), so no tick could say more.
       * Marks are the exception: the admin sees a test's marks once
       * published and never enters or changes one (the owner, 5 December
       * 2026, audit F-028, F-073).
       */
      adminFixed: `The admin sets up the school and manages its staff, and sees every record of the school, health included, though a test's marks only once its teacher publishes them. The admin also does the work of the staff who admit children: admissions, admitting a child (and taking back one admitted by mistake), parents' sign-ins and a child leaving. The admin keeps every child's record too: their details and family, their ${t.Section}, health, remarks and notes on record. The admin can take any register too, and sees every published mark but never enters or changes one, and can send notices to parents, issue report cards and certificates and look after salaries. This kind cannot be changed.`,
      /** Whose records a kind's ticks reach (staff_kinds.reach). */
      reachLegend: "Whose records",
      reachSchool: "Every child in the school",
      reachOwn: "Only the children they teach or look after",
      reachOwnHint: `Their own ${t.Section} as Class teacher, the groups they teach and the ${t.Classes} they are in charge of. Attendance is every ${t.Section}'s either way.`,
      reachLine: (reach: string) =>
        reach === "own"
          ? `For the children they teach or look after; attendance for every ${t.Section}.`
          : "For every child in the school.",
      /** One of Rahat's default kinds, put back to Rahat's ticks and reach. */
      backToDefault: "Restore default",
      backToDefaultAria: (name: string) => `Restore default ticks for ${name}`,
      puttingBack: "Putting back…",
      backToDefaultDone: (name: string) => `${name} has Rahat's default ticks again.`,
      changedFromDefault: "Changed from Rahat's default",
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

      add: "Add kind",
      addHeading: "Add kind",
      addIntro: "Name it, and describe in plain words what the person does. Rahat will suggest what they should be able to do in Rahat; you tick what is right and approve.",
      nameLabel: "Name",
      namePlaceholder: "Bus conductor",
      descriptionLabel: "Description",
      descriptionPlaceholder:
        "Looks after the buses and needs to know which children ride which route and their parents' numbers.",
      suggest: "Suggest abilities",
      suggesting: "Thinking…",
      suggested: (n: number) =>
        n === 0
          ? "Rahat suggests nothing for this description. Tick what this kind should be able to do, if anything."
          : `Rahat suggests ${n === 1 ? "one thing" : `${n} things`}. Tick or untick, then approve.`,
      suggestUnavailable: "Rahat couldn't make a suggestion just now. Tick what this kind should be able to do, then approve.",
      reasonFor: (code: string) => `Why ${code}`,
      approve: "Approve",
      approving: "Approving…",
      approved: (name: string) => `Added ${name}. You can now put staff on it.`,
      neverProposed: "Rahat never suggests School set-up or managing staff: those stay with the Admin.",
      /**
       * A kind's own notice days (Harsh, 5 December 2026, audit F-153: "This
       * number can be the same for every employee of the school or even might
       * vary"). Empty is the school's notice, on School set-up.
       */
      noticeLabel: "Notice period",
      noticeHint:
        "Days' notice someone on this kind gives before their last day. A whole number from 0 to 180. Leave it empty for the school's notice, set in School set-up.",
      noticeSuffix: "days",
      /** The kind's card, when it has notice days of its own. */
      noticeMark: (n: number) => (n === 0 ? "No notice" : n === 1 ? "1 day's notice" : `${n} days' notice`),
    },

    /** Who is Class teacher of each Section (docs/school-architecture.md, part 7). */
    classTeachers: {
      heading: "Class teachers",
      intro: `Who is Class teacher of each ${t.Section} in the session shown. A ${t.Section} has one Class teacher at a time; to change, replace them from a date and the one before ends the day before. The Class teacher takes the attendance, and when they are away, the first teacher of their ${t.Section} that day. Only you assign them; every member of staff can see who they are.`,
      sessionNav: "Session",
      currentMark: "(current)",
      noSession: "Class teachers are set for each academic session. Add your session first.",
      noSessionLink: "Go to Session and terms",
      noSections: (session: string) => `No ${t.Sections} in ${session} yet.`,
      noSectionsLink: `Go to ${t.Classes} and ${t.Sections}`,
      noStaff: "Nobody on your staff can sign in yet. Add them under Add person first.",
      listLabel: (session: string) => `Class teachers in ${session}`,
      none: "No Class teacher yet",
      kinds: { class_teacher: "Class teacher" } as Record<string, string>,
      since: (on: string) => `from ${on}`,
      /** A Class teacher whose last day is set and still ahead, or today (#400). */
      until: (from: string, to: string) => `from ${from} until ${to}`,
      between: (from: string, to: string) => `${from} to ${to}`,
      assign: "Assign",
      assignAria: (label: string) => `Assign a Class teacher to ${label}`,
      assignHeading: (label: string) => `Assign a Class teacher to ${label}`,
      assigning: "Assigning…",
      assigned: (name: string, kind: string, label: string) => `${name} is ${kind} of ${label}.`,
      replace: "Replace",
      replaceAria: (label: string) => `Replace the Class teacher of ${label}`,
      replaceHeading: (label: string) => `Replace the Class teacher of ${label}`,
      replacing: "Replacing…",
      replaced: (name: string, label: string, on: string) => `${name} is Class teacher of ${label} from ${on}.`,
      end: "Ends on",
      endAria: (name: string, label: string) => `End ${name}'s time as Class teacher of ${label}`,
      endConfirm: "End it",
      ending: "Ending…",
      ended: (name: string, on: string) => `${name}'s responsibility ended on ${on}.`,
      /** The same, said of a last day still ahead, or today (#400). */
      ends: (name: string, on: string) => `${name}'s responsibility ends on ${on}.`,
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
      intro: "In charge of a part of the school, head of department, examination duty: every school starts with the usual ones, and you can stop using any or add your own. Who holds each is kept with dates. Class teacher is built into Rahat and set under Class teachers.",
      kinds: {
        heading: "Your school's responsibilities",
        add: "Add responsibility",
        addLabel: "Responsibility",
        adding: "Adding…",
        added: (label: string) => `Added ${label}.`,
        empty: "None yet. Add one, such as Head of department.",
        remove: "Remove",
        removeAria: (label: string) => `Remove the responsibility ${label}`,
        removeWhat: (label: string) => `the responsibility ${label}`,
        removeNote: "Only a responsibility nobody has held can be removed.",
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
        /** One with a last day still ahead: it is held through that day (#647). */
        until: (from: string, to: string) => `from ${from} until ${to}`,
        between: (from: string, to: string) => `${from} to ${to}`,
        end: "Ends on",
        endAria: (name: string, label: string) => `End ${name}'s time as ${label}`,
        endConfirm: "End it",
        ending: "Ending…",
        ended: (name: string, on: string) => `${name}'s responsibility ended on ${on}.`,
        /** Its last day is still ahead. */
        ends: (name: string, on: string) => `${name}'s responsibility ends on ${on}.`,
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
      kindOwnBusOnly:
        "A driver or marshal signs in to their own bus only, so someone who already signs in to your school's pages cannot be changed to one.",
      alreadyStaff: "That email address is already on your school's staff.",
      // The address is the sign-in of an account that belongs to no school
      // (20261124010000). The words do not say whose it is.
      emailNotForSchools: "That email address cannot be given a sign-in at a school. Use another address for this person.",
      lastAdmin: "Your school's last admin cannot be removed or changed to another kind.",
      leftBeforeJoined: "A person cannot leave before they joined.",
      /**
       * A joining day moves ahead only once no open paper waits on the person
       * (#1980): they still sign it, or sent it. Whoever sent it can finish or
       * withdraw it, so the words name them, each time by name (the
       * coordinator, 26 December 2026). Nulls are what the refusal did not say.
       * `left`: the person's last day has passed (they are being taken back),
       * as the refusal says by the last day signing_place_holder() goes by.
       */
      joiningDaySigningOpen: (paper: {
        person: string | null;
        title: string | null;
        about: string | null;
        sender: string | null;
        sent: boolean | null;
        left?: boolean | null;
      }) => {
        const { person, title, about, sender, sent, left } = paper;
        if (!person || !title) {
          return "This person still signs, or sent, a paper that is still being signed. Once it is signed and finished, or withdrawn, move the joining day.";
        }
        const named = paperName(title, about);
        const then = `Then move ${person}'s joining day.`;
        // Its sender finishes it only once every place is signed (tap_to_complete()
        // refuses before, signing_not_ready), so a signer's way out is to sign, and
        // the sender's is to withdraw it, which they can do at any time.
        if (sent) return `${person} sent ${named}, which is still being signed. ${person} can finish it once everyone has signed, or withdraw it now. ${then}`;
        // Someone who has left signs nothing: from the day after their last day
        // their place is with whoever holds their post (signing_place_holder()).
        if (left) {
          return sender
            ? `${named}, which ${sender} sent, still has ${person}'s place to sign. Whoever signs in ${person}'s place can sign it, or ${sender} can withdraw it. ${then}`
            : `${named} still has ${person}'s place to sign. Whoever signs in ${person}'s place can sign it, or whoever sent it can withdraw it. ${then}`;
        }
        return sender
          ? `${person} still signs ${named}, which ${sender} sent. ${person} can sign it, or ${sender} can withdraw it. ${then}`
          : `${person} still signs ${named}. ${person} can sign it, or whoever sent it can withdraw it. ${then}`;
      },
      // The sign-in found for this address was handed on to someone else at
      // another school a moment before the save (handed_on_sign_in_guard(),
      // 20261223150000); saving again looks the address up afresh.
      signInHandedOn: "The sign-in for this address was handed on to someone else a moment ago. Save again.",
      // A school's admin account stays (audit F-039): the database refuses its
      // last day while no other admin account is in use without one, and the
      // principal or another admin hands it on instead. Until Hand on reaches
      // schools (HAND_ON_OPEN), the way on is another admin account first.
      adminAccountStays: HAND_ON_OPEN
        ? "This admin account cannot be given a last day while it is the only one in use. When the person looking after it leaves, the principal hands it on to the next person from its page on People."
        : "This admin account cannot be given a last day while it is the only one in use. Make the next person an admin first, then give this one its last day.",
      /**
       * A department that is switched on always has someone in it (the owner,
       * 20 November 2026), so the database refuses a last day or a removal that
       * would leave one with nobody. `from` is that first empty day in words.
       */
      departmentWouldBeEmpty: (department: string | null, from: string | null, isOffice: boolean) =>
        // The way through is on School set-up › Departments (D2), which this
        // page names. Only someone who can sign in keeps a department staffed
        // (#901), and the Office goes by the name the school gave it.
        isOffice
          ? `${officeStartingSentence(department)} would have nobody in it who can sign in${from ? ` from ${from}` : ""}. ${officeStartingSentence(department)} always has someone in it who can: put someone else in it first, on the Departments page.`
          : department
            ? `${department} would have nobody in it who can sign in${from ? ` from ${from}` : ""}. A department that is switched on always has someone in it who can: put someone else in ${department} first, or switch it off, on the Departments page.`
            : "A department would be left with nobody in it who can sign in. A department that is switched on always has someone in it who can: put someone else in it first, or switch it off, on the Departments page.",
      /**
       * The same rule, asked of a kind of account: only someone who can sign
       * in keeps a department staffed (#901), so moving someone to a kind with
       * no sign-in is refused when it would leave one with nobody who can.
       */
      kindWouldEmptyDepartment: (department: string | null, from: string | null, isOffice: boolean) => {
        const where = isOffice ? officeStartingSentence(department) : (department ?? "A department");
        const way = isOffice
          ? "put someone else in it first, on the Departments page."
          : `put someone else in ${department ?? "it"} first, or switch it off, on the Departments page.`;
        return `That kind of account can't sign in, and a department that is switched on always has someone in it who can. ${where} would have nobody who can sign in${from ? ` from ${from}` : ""}: ${way}`;
      },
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
      kindNoticeDays: "A kind's notice is a whole number of days from 0 to 180. Leave it empty for the school's notice.",
      /** Keeping fees or transport reads every child's, so a kind that reaches only its own children cannot (Permission.everyChild). */
      needsEveryChild: (sentence: string) =>
        `"${sentence}" is for a kind that reaches every child. Choose "Every child in the school", or untick it.`,
      adminOnly: "School set-up and managing staff stay with the Admin.",
      adminKindFixed: "The Admin kind cannot be changed or retired.",
      notRahatsKind: "Only Rahat's own kinds have a default to go back to.",
      signInsUnavailable: "Sign-ins aren't wired up on this copy of Rahat yet.",
      // Said after "Removed <name>." when the removal went through and the sign-out after it failed (#900).
      notSignedOut: "Rahat couldn't sign them out of their devices just now, but they can no longer open your school's pages.",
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
      // An end moves a last day earlier, never later (#647).
      alreadyEnds: (day: string) => `It already ends on ${day}. To end it sooner, choose an earlier day.`,
      responsibilityLabelRequired: "Give it a name, such as Head of department.",
      responsibilityLabelTooLong: `Keep the name to ${FIELD_LIMITS.responsibilityLabel} characters.`,
      responsibilityDuplicate: "Your school already has that responsibility.",
      responsibilityReserved: "Class teacher is built into Rahat already.",
      responsibilityInUse: "Someone holds or has held that responsibility, so it stays on the list.",
      // The staff presets (#225)
      responsibilityRetired: "Your school has stopped using that responsibility. Use it again first.",
      responsibilityPresetKept: "Rahat's usual responsibilities are stopped, not removed. Use Stop using instead.",
      classesUnknown: `Choose ${t.Classes} from your school, each once.`,
      givenForClasses: `This responsibility is given for ${t.Classes} or for the whole school, not for a ${t.Section} or a subject.`,
      departmentsUnknown: "Only a Leave approver holds departments. Choose switched-on departments of your school, each once.",
      groupGone: "That house, club or team is closed or no longer there. Reload the page.",
      tooMuchAtOnce: "That is more than Rahat records at once. Add the rest on their page.",
      sectionHasClassTeacher: (name: string) =>
        `This ${t.Section} already has a Class teacher${name ? `, ${name}` : ""}. A ${t.Section} has one at a time: use Replace on the Class teachers list.`,
      replaceAfter: (name: string, day: string) =>
        `${name || "The Class teacher"} became Class teacher on ${day}. Choose a later day for the new one to start.`,
      titleOfAnotherKind: (kind: string) =>
        `That post title belongs to ${kind ? `the ${kind} kind` : "another kind"}. Choose one of this kind's titles, or None.`,
    },
  };
}
