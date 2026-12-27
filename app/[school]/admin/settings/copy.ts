/**
 * The words of the Settings page (docs/school-architecture.md, part 10,
 * "Settings"): the school's word for Class, its word for Section, its pass
 * mark, Messages' two settings (capability 3, R14) and the times families
 * come to a parent-teacher meeting by roll number (audit F-286). The actions in app/actions/setup-settings.ts return these too, so
 * a refusal reads the same wherever it is shown.
 *
 * HONEST ABOUT WHAT A SETTING DOES TODAY. The words for Class and Section
 * name them on the staff screens rebuilt since step 5. The pass mark draws
 * the line on a Section's "How it is doing" pages in Classes, for the
 * principal and the admin (3 November 2026), and no line while none is set.
 * The board, the UDISE code and the affiliation number are printed on a
 * leaving child's cover page; the board also lets Attendance rules propose
 * CBSE's rule for Classes 10 and 12, which the admin still saves
 * (lib/attendance-rules/setup.ts), and at a CBSE school opens Board
 * registration and has Rahat ask the families of Classes 9 to 12 to check
 * their child's details (students/board-registration, 20261225040000). The school's name is shown to parents. Whom parents may write to is the address book their New message
 * offers (request_people()). The standing-answer hours set how long a
 * teacher's typed answer is kept; Rahat gives one again only once a checker
 * is switched on (STANDING_CHECKER, lib/requests/standing-checks.ts), so that
 * note takes whether it is. The notes below say exactly that, and must change
 * when it stops being true.
 */

import { lastRollWithTime, MAX_ROLL, PTM_WORDS, ptmSlot } from "@/lib/calendar/ptm-times";
import { isValidSettingValue, type EarlyCollection, type PtmTimes } from "@/lib/settings/registry";
import type { Terms } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";
import { AFFILIATION_MAX, UDISE_DIGITS } from "./details";
import type { ClassRename } from "./rename";

/**
 * A card's heading from the words it offers: "Class, Grade or Standard",
 * "Section or Division". Built from the registry (lib/settings/registry.ts),
 * so a word added there is offered and named here at once. Kept outside
 * settingsCopy() because it names the registry's words, not the school's.
 */
export function choiceHeading(words: readonly string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`;
}

export function settingsCopy(t: Terms) {
  /** Said on both word cards: where the school's words appear today. */
  const whereShown = "These words show in School set-up and on your staff's home page.";

  return {
    title: "Settings",
    intro: "Your school's details, and choices that apply to your whole school.",
    details: {
      heading: "School details",
      name: "School name",
      nameHint: "As parents know it. Parents see it beside their child's details.",
      board: "Board",
      boardHint: "Tap one, or type your school's own.",
      suggestions: "Suggestions for the board",
      udise: "UDISE code",
      udiseHint: `Your school's ${UDISE_DIGITS}-digit code.`,
      affiliation: "Affiliation number",
      affiliationHint: "The number your board gave your school. It is printed on the cover page of a leaving child's school transfer package.",
      optional: "Optional",
      notUsed: `Your board, UDISE code and affiliation number are printed on the cover page of a leaving child's school transfer package. Your board also suggests the Board's attendance rule for ${t.Classes} 10 and 12 on Attendance rules, and nothing changes until you save that rule there. At a CBSE school, Rahat asks the families of ${t.Classes} 9 to 12 from 1 September each year to check their child's details, and the office finds them under Board registration on Students.`,
      saved: "Saved.",
      errors: {
        nameMissing: "Write your school's name.",
        nameTooLong: `That name is too long. Keep it to ${FIELD_LIMITS.schoolName} letters or fewer.`,
        boardTooLong: `That is too long for a board. Keep it to ${FIELD_LIMITS.board} letters or fewer.`,
        notUdise: `A UDISE code is ${UDISE_DIGITS} digits. Check it, or leave it empty.`,
        affiliationTooLong: `That is too long for an affiliation number. Keep it to ${AFFILIATION_MAX} letters or fewer.`,
      },
    },
    classWord: {
      legend: `What your school calls each year of school, such as ${t.Class} VIII`,
      /** `next`: the words as they will be once this word is saved. */
      preview: (next: Terms) =>
        `School set-up will say "${next.Classes} and ${next.Sections}" and "Add a ${next.Class}". "Class teacher" keeps its name.`,
      whereShown,
      /** The checkbox that renames the Classes named with the old word, with the first and last as examples. */
      renameLabel: (renames: readonly ClassRename[]) => {
        if (renames.length === 0) return "";
        const first = renames[0];
        const last = renames[renames.length - 1];
        if (renames.length === 1) return `Also rename ${first.from} to ${first.to}`;
        if (renames.length === 2) {
          return `Also rename 2 ${t.Classes}, from ${first.from} and ${last.from} to ${first.to} and ${last.to}`;
        }
        return `Also rename ${renames.length} ${t.Classes}, from ${first.from} … ${last.from} to ${first.to} … ${last.to}`;
      },
      /** Shown when the admin unticks the renaming. */
      keepNames: (next: Terms, example: string) =>
        `Your ${next.Classes} keep their names, such as ${example}. You can rename them in ${next.Classes} and ${next.Sections}.`,
      saved: "Saved.",
      savedRenamed: (count: number, next: Terms) =>
        count === 1 ? `Saved. 1 ${next.Class} renamed.` : `Saved. ${count} ${next.Classes} renamed.`,
      errors: {
        taken: (r: ClassRename) =>
          `There is already a ${t.Class} called ${r.to}, so ${r.from} cannot become ${r.to}. Rename one of them in ${t.Classes} and ${t.Sections} first, or save without renaming.`,
        tooLong: (r: ClassRename) =>
          `${r.to} would be too long for a ${t.Class}'s name. Shorten ${r.from} in ${t.Classes} and ${t.Sections} first, or save without renaming.`,
      },
    },
    sectionWord: {
      legend: `What your school calls each group of a ${t.Class}, such as the B in IV-B`,
      /** `label`: one of the school's own Section labels, or an example. */
      preview: (next: Terms, label: string) =>
        `School set-up will say "${next.Classes} and ${next.Sections}". Labels such as ${label} stay as they are.`,
      exampleLabel: "IV-A",
      whereShown,
    },
    passMark: {
      heading: "Pass mark",
      current: (percent: number | null) => (percent === null ? "No pass mark set" : `Pass mark: ${percent}%`),
      label: "Pass mark",
      hint: "A whole number from 1 to 100, as a percentage.",
      /** Beside the box; hidden from screen readers, as the hint says it. */
      suffix: "%",
      note: `The principal and you see it as the pass line on each ${t.Section}'s "How it is doing" page in ${t.Classes}. While none is set, no pass line is shown.`,
      remove: "Remove",
      removeWhat: (percent: number) => `the pass mark (${percent}%)`,
      removing: "Removing…",
      removed: "Pass mark removed.",
    },
    parentsMayMessage: {
      heading: "Who parents can write to",
      legend: "In Messages, a parent can write to someone at your school about their child. Whom can they choose?",
      options: {
        all_staff: {
          label: "Anyone on your staff",
          description: "Their child's Class teacher and subject teachers, the office and the principal first, then any member of staff on Rahat.",
        },
        child_staff: {
          label: "Their child's teachers and the principal",
          description: "Their child's Class teacher and subject teachers, the office and the principal, and nobody else.",
        },
      },
      note: "Parents can always write to the office.",
    },
    earlyCollection: {
      heading: "Early collection",
      legend: "When a child leaves before the last bell, who may collect them at reception?",
      options: {
        off: {
          label: "Off",
          description: "Nobody can be recorded as collecting a child early. Rahat starts here until you choose.",
        },
        parents_only: {
          label: "Parents only",
          description: "Only the child's parents.",
        },
        family_list: {
          label: "Family list",
          description: "The parents, and the people each family lists on Rahat, such as a grandfather or the van driver.",
        },
        office_list: {
          label: "Office list",
          description: "The parents, and the people the office lists on each child's record.",
        },
      },
      note: `The office checks an ID at reception (the school's parent card or another photo ID) and records each collection on the child's record. The child's Class teacher is told at once, and the ${t.Section}'s attendance register shows when the child left. Changing who keeps the list takes everyone off it, so whoever keeps it next adds again the people it trusts.`,
      /** The box a change of who keeps the list opens first: "You are about to remove everyone the families have listed …". */
      emptyWhat: (keeper: EarlyCollection) =>
        keeper === "office_list" ? "everyone the office has listed to collect a child early" : "everyone the families have listed to collect a child early",
      emptyNote: "Changing who keeps the list takes everyone off every child's list. The record keeps who was on it, and whoever keeps the list next adds again the people it trusts.",
      // The confirming button saves the choice too, so it says both (CLAUDE.md: a word that would hide what happens keeps it).
      emptyConfirm: "Save & remove",
      /** Nothing saved: the school's choice changed since the page opened (another admin, another tab). */
      changedElsewhere: (present: string) => `Nothing was saved: this changed since the page opened, and it is now ${present}. Save again if you still want your choice.`,
    },
    homeworkHandIn: {
      heading: "Homework",
      legend: "How does finished homework come back to the teacher?",
      options: {
        in_class: {
          label: "On paper",
          description: "Handed in at school.",
        },
        online_too: {
          label: "Online too",
          description: "On paper, or a family photographs it and hands it in on their child's page. The teacher opens it beside the child's name.",
        },
      },
      note: "Either way, every family reads the homework and opens its worksheets in Rahat.",
    },
    standingAnswers: {
      heading: "Reusing teachers' answers",
      current: (hours: number) => (hours === 0 ? "Never reused" : `Reused for ${hours} hours`),
      label: "Hours",
      hint: "A whole number from 0 to 168, which is a week. 0 means never. Leave it empty for Rahat's 36 hours.",
      /** Beside the box; hidden from screen readers, as the hint says it. */
      suffix: "hours",
      /** `givenAgain`: whether Rahat gives kept answers again yet. */
      note: (givenAgain: boolean) =>
        `When a Class teacher or a subject teacher types an answer to a parent's question, Rahat can give the same answer, with the teacher's name, to the other parents of that ${t.Section} or subject who ask the same thing, for this many hours. It checks first that the question is the same and that the answer is true for every parent.` +
        (givenAgain ? "" : " Rahat isn't giving answers again yet: it starts once those checks have passed their test."),
      reset: "Saved. Back to Rahat's 36 hours.",
      errors: {
        notWholeNumber: "Write the hours as a whole number, such as 36.",
        outOfRange: "The hours must be from 0 to 168.",
      },
    },
    lateWork: {
      heading: "Late work moving up",
      current: (days: number) => (days === 1 ? "1 school day at each step" : `${days} school days at each step`),
      label: "School days",
      hint: "A whole number from 1 to 5. Leave it empty for Rahat's 1 school day.",
      /** Beside the box; hidden from screen readers, as the hint says it. */
      suffix: "school days",
      note:
        "When work a colleague asked for with a needed-by day is still not done after that day, or a parent's message to the office or a department has no reply, Rahat first reminds whoever has it. After this many more school days it reaches the one above them (their department's head, the in-charge of that part of the school, or the admin), and after as many again, the principal. The principal, and the head above someone's own conversation, see only that it is late and who has it, never the messages; a department's head and the admin open a department's work as they always could.",
      reset: "Saved. Back to Rahat's 1 school day.",
      errors: {
        notWholeNumber: "Write the school days as a whole number, such as 2.",
        outOfRange: "The school days must be from 1 to 5.",
      },
    },
    noticePeriod: {
      heading: "Notice period",
      current: (staff: number, family: number, leaver: number, familyLeaver: number) =>
        `Staff give ${daysNotice(staff)} notice; families give ${daysNotice(family)}. After their last day, a member of staff keeps ${leaverDays(leaver)}. After their child's last day, a family keeps ${familyLeaverDays(familyLeaver)}.`,
      staffLabel: "Staff notice",
      // A kind of staff can have its own notice days (audit F-153), on its card under Staff.
      staffHint:
        "Days' notice a member of staff gives. A whole number from 0 to 180. Leave it empty for Rahat's 30 days. A kind of account can have its own, on Staff › Kinds of account.",
      familyLabel: "Family notice",
      familyHint: "Days' notice a family gives. A whole number from 0 to 60. Leave it empty for Rahat's 30 days.",
      leaverLabel: "Staff access",
      leaverHint: "Days a member of staff can still sign in to Your time after their last day. A whole number from 0 to 14. Leave it empty for Rahat's 2 days.",
      familyLeaverLabel: "Family access",
      familyLeaverHint:
        "Days a family still reads their child's pages and documents, and writes to the office and the principal, after the child's last day. A whole number from 0 to 365. Leave it empty for Rahat's 90 days.",
      /** Beside each box; hidden from screen readers, as the hint says it. */
      suffix: "days",
      note:
        "How far ahead the school asks to be told that someone is leaving. A member of staff gives notice from My details, and the admin confirms it; a family tells the school on their child's page, and the office records it. A last day that comes with less notice is never refused: Rahat says it is less than the school's notice and still saves it. For the days after their last day, a member of staff signs in to Your time at the school only: their own payslips, their own files to read and download, and messages to the office. For the days after their child's last day, a family reads the child's pages and documents and writes to the office and the principal, without the Rahat bar; their diary goes seven days later. A lower number for families shuts them out at once, but nothing of theirs is erased until seven days after the change. The days count whether the school is open or not.",
      errors: {
        notWholeNumber: "Write the days as a whole number, such as 30.",
        staffOutOfRange: "A member of staff's notice must be from 0 to 180 days.",
        familyOutOfRange: "A family's notice must be from 0 to 60 days: the office records a leaving at most 60 days ahead.",
        leaverOutOfRange: "The days after a last day must be from 0 to 14.",
        familyLeaverOutOfRange: "A family's days after their child's last day must be from 0 to 365.",
      },
    },
    // Whom families ask about their child's data (docs/parents-consent.md): the
    // consent page must name someone they can reach.
    familyContact: {
      heading: "Families' data questions",
      /** `who`: the person chosen, while they work here; null when families see the admin's name instead. */
      current: (who: string | null) => (who === null ? "Families see the admin's name" : `Families ask ${who}`),
      left: (who: string) => `${who} has left the school. Choose someone else.`,
      person: "Person",
      choose: "Choose",
      phone: "Phone",
      phoneHint: "A number families may call. Give this, an email, or both.",
      email: "Email",
      emailHint: "An address families may write to.",
      note: "The page that asks each parent for consent names this person, for questions about what the school keeps about their child. Families see the phone and email you write here, and nothing from the person's own record.",
      errors: {
        staffMissing: "Choose a person.",
        staffWrong: "Choose someone who works at the school today.",
        noReach: "Give a phone or an email families can use.",
        phoneWrong: "Check the phone: 6 to 20 digits, spaces and hyphens, such as 98765 43210.",
        emailWrong: "Check the email. It reads like office@school.in.",
      },
    },
    /** Parent-teacher meeting times by roll number (audit F-286; lib/calendar/ptm-times.ts). */
    ptmTimes: {
      heading: "Parent-teacher meetings",
      /**
       * "9 am to 10 am (roll numbers 1 to 15), then 10 am to 11 am (roll numbers 16 to 30), and so on.", then
       * where the times stop before midnight, since a later roll number gets no time (#1891).
       */
      current: (t: PtmTimes | null) => {
        if (!t || !isValidSettingValue("ptm_times", t)) return "No times by roll number: families aren't given a time.";
        const first = ptmSlot("1", t);
        const next = ptmSlot(String(t.per_slot + 1), t);
        if (!first) return "No times by roll number: families aren't given a time.";
        const reach = lastRollWithTime(t);
        const stop = reach < MAX_ROLL ? ` The times reach roll number ${reach} before midnight; a later roll number gets no time.` : "";
        return (next ? `${PTM_WORDS.slot(first)}, then ${PTM_WORDS.slot(next)}, and so on.` : `${PTM_WORDS.slot(first)}.`) + stop;
      },
      fromLabel: "First slot",
      fromHint: "When the first families come, such as 9:00 am.",
      perSlotLabel: "Roll numbers",
      perSlotHint: "How many roll numbers each slot holds. A whole number from 1 to 100, such as 15.",
      perSlotSuffix: "a slot",
      minutesLabel: "Slot length",
      minutesHint: "How long each slot lasts. A whole number from 5 to 240, such as 60.",
      minutesSuffix: "minutes",
      note: `With 15 roll numbers a slot, the families of roll numbers 1 to 15 of each ${t.Section} come in the first slot on every parent-teacher meeting day, 16 to 30 in the next, and so on, each to their own Class teacher. Each family sees its child's time on its calendar, and the Class teacher sees who comes when. A child whose roll number is missing or isn't a whole number, or whose slot would end after midnight, gets no time, and the Class teacher tells that family when to come. Leave all three boxes empty for no times.`,
      removed: "Saved. Families aren't given a time.",
      errors: {
        fromMissing: "Write when the first slot starts.",
        notATime: "Write the time as hours and minutes, such as 09:00.",
        perSlotMissing: "Write how many roll numbers each slot holds.",
        perSlotOutOfRange: "A slot holds from 1 to 100 roll numbers.",
        minutesMissing: "Write how many minutes each slot lasts.",
        minutesOutOfRange: "A slot lasts from 5 to 240 minutes.",
        notWholeNumber: "Write a whole number, such as 15.",
        noSlotBeforeMidnight: "The first slot must end before midnight.",
      },
    },
    errors: {
      notAnOption: "Choose one of the words offered.",
      notWholeNumber: "Write the pass mark as a whole number, such as 33.",
      outOfRange: "The pass mark must be from 1 to 100.",
    },
  };
}

/** "2 days of their own payslips, files and messages to the office", "no days: their time ends with their last day". */
function leaverDays(n: number): string {
  if (n === 0) return "nothing: their time at the school ends with their last day";
  return `${n === 1 ? "1 day" : `${n} days`} of their own payslips, files and messages to the office`;
}

/** "90 days of their child's pages, documents and messages", "nothing: their time ends with their child's last day". */
function familyLeaverDays(n: number): string {
  if (n === 0) return "nothing: their time at the school ends with their child's last day";
  return `${n === 1 ? "1 day" : `${n} days`} of their child's pages, documents and messages to the office and the principal`;
}

/** "30 days'", "1 day's". */
function daysNotice(n: number): string {
  return n === 1 ? "1 day's" : `${n} days'`;
}

export type SettingsCopy = ReturnType<typeof settingsCopy>;
