/**
 * The words of the "Parent's sign-in" part of a child's record
 * (docs/admissions.md, step 9a): who signs in to Rahat for the child, and the
 * office correcting the email, giving the sign-in to the other parent, or
 * taking it away. Kept apart from the component so a test can read them.
 */

import { COULDNT_REACH } from "@/lib/documents/words";
import { changeLabel, updatedBy, valueShown } from "@/lib/parent/details";
import type { Terms } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";

const RELATIONS: Record<string, string> = { father: "Father", mother: "Mother", guardian: "Guardian" };

/** A relation as the record holds it, in words: Father, Mother, Guardian, or the guardian's own word. */
export function relationWord(relation: string | null): string {
  if (!relation) return "Parent";
  return RELATIONS[relation] ?? relation.charAt(0).toUpperCase() + relation.slice(1);
}

/** "Aarav", "Aarav and Diya", "Aarav, Diya and Kabir". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export const SIGN_IN_COPY = {
  heading: "Parent's sign-in",
  intro: (child: string) => `One parent signs in to Rahat for ${child}, and sees ${child} only after confirming that ${child} is their child.`,
  nobody: (child: string) => `No parent signs in to Rahat for ${child} yet.`,
  noParents: "No parents are recorded for this child, so there is no one to give a sign-in to.",
  signsIn: (email: string | null) => (email ? `Signs in to Rahat with ${email}.` : "Signs in to Rahat."),
  doesNotSignIn: "Doesn't sign in to Rahat.",
  mainContact: "main contact",
  pending: (child: string) => `Hasn't confirmed that ${child} is their child yet.`,
  confirmed: (child: string, when: string) => `Confirmed ${child} on ${when}.`,
  denied: (child: string, when: string) => `Said on ${when} that ${child} isn't their child. Check the email with the family.`,
  adminNote: "The office gives and changes parents' sign-ins; as the admin you can see them.",
  arrivedFailed: "Rahat couldn't give the sign-in when the child was admitted. Give it below.",
  /** On a record whose admission was taken back (#894): a sign-in is only taken away here. */
  takenBack: (child: string) =>
    `${child}'s admission was taken back, so no sign-in is given or changed here. A parent who signs in for ${child} sees no child on this record; remove the sign-in if they have no other child at the school.`,
  actions: {
    change: "Change email",
    give: "Give sign-in",
    giveInstead: "Move sign-in",
    take: "Remove sign-in",
    cancel: "Cancel",
  },
  // What the box before taking a sign-in away names (components/app/ConfirmDelete.tsx).
  takeWhat: (parent: string) => `${parent} from the parent sign-in`,
  // What a screen reader says for each button, since two parents on one child show the same visible words.
  actionsAria: {
    change: (parent: string) => `Change email for ${parent}`,
    give: (parent: string) => `Give sign-in to ${parent}`,
    giveInstead: (parent: string) => `Move sign-in to ${parent}`,
    take: (parent: string) => `Remove sign-in from ${parent}`,
  },
  form: {
    email: "Sign-in email",
    emailHint: "Rahat sends it a welcome email saying how to sign in. There is no link in it.",
    saveChange: "Save & email",
    saveGive: "Give & email",
    saving: "Saving…",
  },
  notes: {
    change: (child: string, others: string) =>
      `The old address then no longer sees ${child}${others ? ` or ${others}` : ""}. The new one confirms ${child} first.`,
    moveFrom: (holders: string, child: string, others: string) =>
      `${holders} then no longer signs in for ${child}${others ? ` or ${others}` : ""}.`,
    alsoCovers: (name: string, others: string) => `The sign-in also covers ${others}, once ${name} confirms them.`,
    take: (name: string, child: string, others: string) =>
      `${name} then no longer signs in for ${child}${others ? ` or ${others}` : ""}. Their name, phone and email stay on the record.`,
  },
  done: {
    taken: (name: string) => `Done. ${name} no longer signs in to Rahat.`,
    moved: (names: string) => `${names} no longer signs in.`,
  },
};

/**
 * The words of "Leaving the school" on a child's record (the documents'
 * signing tail, S3): the office records the last day and the reason, and
 * then the transfer certificate is made from the school's own format.
 */
export const LEAVING_COPY = {
  heading: "Leaving the school",
  /** familyDays: the school's days after a last day that a family still reads their child (90 unless it chose another number, #1187). */
  intro: (child: string, familyDays: number) =>
    `When ${child} leaves, record the last day and why. ${child}'s place ends that day; nothing is deleted, and ${
      familyDays > 0
        ? `the family still sees ${child} on Rahat for ${familyDays === 1 ? "1 day" : `${familyDays} days`} after it.`
        : `the family sees ${child} on Rahat up to that day only.`
    }`,
  record: "Record leaving",
  lastDay: "Last day",
  reason: "Reason",
  reasonHint: "As the transfer certificate should say it, for example \"Family moving to Pune\".",
  sure: (child: string) => `This ends ${child}'s place and admission on that day. The day can be corrected here later; the leaving itself can't be taken back from this page.`,
  recordYes: "Record it",
  recording: "Recording…",
  cancel: "Cancel",
  /** "leaves" up to and including the last day, when the child is still at school, and "left" from the day after (#1026). Days are yyyy-mm-dd. */
  left: (child: string, lastDay: string, today: string, day: string) =>
    lastDay >= today ? `${child} leaves the school on ${day}.` : `${child} left the school on ${day}.`,
  leftReason: (reason: string) => `Reason: ${reason}`,
  /**
   * What the family still owes, for whoever keeps fees, who follows it up
   * during the notice period (Harsh, 2 December 2026, option a; audit F-021,
   * item d55). Amount and months as the Fees pages write them.
   */
  fees: {
    owed: (amount: string, months: string) => `Fees still owed: ${amount} for ${months}.`,
    none: "No fees owed.",
    open: "Open fees",
  },
  recorded: "Recorded. Make the certificate below when you are ready.",
  /** "Correct" beside the last day once it is recorded (#1871). */
  correct: {
    open: "Correct",
    intro: (child: string) => `${child}'s leaving stays recorded; only the last day moves. The old day stays on this page, with your name and why it changed.`,
    already: "Already done, and left as it is:",
    printAgain: "Whoever issues certificates prints one again with the right day by Correct it, under Documents.",
    signing: "One being signed keeps the last day it was sent with. If that is the old day, whoever sent it withdraws it and sends a new one.",
    lastDay: "Last day",
    why: "Reason",
    whyHint: "Why the day changes, for example \"The family's letter says 20 January\".",
    reading: "Reading what would change…",
    notRead: "Rahat couldn't read what would change just now.",
    retry: "Try again",
    heading: (day: string, child: string) => `If ${day} is ${child}'s last day:`,
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    saved: (day: string) => `The last day is now ${day}.`,
    notListed: (child: string) => `Something could not be given back, and Rahat couldn't list what just now. Look at ${child}'s groups, clubs, bus and any planned move to another Section.`,
    done: "Done",
  },
  tc: {
    heading: "Transfer certificate",
    intro: (child: string) =>
      `Rahat fills in the school's transfer certificate from ${child}'s record, as a new document in your Workspace. Check it there; the principal then sends it for signing, and the Class teacher, the person who checked it and the principal sign it in Rahat.`,
    which: "Certificate",
    term: "Attendance for",
    make: "Make certificate",
    makeNamed: (name: string) => `Make "${name}"`,
    making: "Making…",
    none: "The school hasn't shown Rahat its transfer certificate yet. The admin adds it under School set-up, Documents; then it can be made here.",
    noTerms: "This certificate names a term's attendance, and the school has no terms set yet.",
    /** Beside Make certificate when the school's certificate asks about dues: the Madras High Court forbids fee arrears on a transfer certificate (W.A. 3075 of 2021, 19 July 2024). */
    duesNote: "This certificate asks about school dues. Never write on it what the family still owes.",
  },
  errors: {
    day: "Choose the last day at school.",
    ahead: "That day is more than two months away. Record leaving nearer the time.",
    reason: "Write why the child is leaving, in up to 200 characters.",
    notAdmitted: "This child's leaving is already recorded.",
    tooEarly: "That day is before the child's place or admission began. Choose a later day.",
    attendanceAfter: "The child is marked in the attendance register after that day, so it can't be their last day. Choose a later day.",
    nextSession: "That day is after the end of the session the child's groups belong to. Choose a day in that session.",
    notRecorded: "This child has no last day recorded now. Open the page again.",
    changedSince: "Someone changed this last day since you opened the page. Open it again to see the day that stands.",
    sameDay: "That is the last day already recorded. Choose another day.",
    why: "Write why the day changes, in up to 200 characters.",
    placeAfter: "The child has a place in a Section starting after that day. Choose a later day, or ask the admin about that place.",
    marksAfter: "The child has marks in a test held after that day. Choose a later day, or ask the teacher to correct the mark first.",
    marksUndated: "The child has a mark in a test with no date yet, in a group they joined after that day. Choose a later day, or ask the teacher to correct the mark first.",
    notAllowed: "Only whoever admits children (the office) records a child leaving.",
    signIn: "Your sign-in has ended. Sign in again, then try once more.",
    tryAgain: "Rahat couldn't record it just now. Try again in a moment.",
  },
};

/**
 * What to say when what would change with a corrected last day could not be
 * read (#1871), or null when the day itself was refused: only a refused day
 * holds Save.
 */
export function listNotRead(error: string): string | null {
  if (error === LEAVING_COPY.errors.tryAgain) return LEAVING_COPY.correct.notRead;
  return error === COULDNT_REACH || error === LEAVING_COPY.errors.signIn ? error : null;
}

/**
 * The words of "Move to another Section" on a child's record (docs/build-plan.md,
 * 4.1): whoever places children in the child's Sections moves them mid-year
 * (lib/school/section-move.ts), in the school's own words for Class and
 * Section (lib/terms.ts). The seats are said as the admit page says them.
 */
export function moveCopy(t: Terms) {
  return {
    heading: `Move to another ${t.Section}`,
    intro: (child: string, from: string) =>
      `Choose the ${t.Section} and the first day there. From today, ${child} moves at once; for a later day, Rahat moves ${child} at the start of that day. Attendance, marks and notes from ${child}'s days in ${from} stay where they are.`,
    move: "Move",
    section: t.Section,
    choose: "Choose…",
    seats: (children: number, capacity: number | null) =>
      capacity === null ? (children === 1 ? "1 child" : `${children} children`) : `${children} of ${capacity}`,
    suggested: (label: string) => `${label} has the most free seats.`,
    full: (label: string, children: number, capacity: number) =>
      `${label} has ${children} ${children === 1 ? "child" : "children"} and room for ${capacity}. Moving this child makes it ${children + 1}. You can still go ahead.`,
    firstDay: "First day",
    /** The first day when only today can be chosen (the school year's last day). */
    today: (day: string) => `Today, ${day}`,
    rollNo: "Roll number",
    optional: "Optional",
    rollNoHint: (label: string) => `Rahat suggests the next roll number in ${label}.`,
    sure: (child: string, from: string, to: string) =>
      `${child} then joins ${to} and its groups from today. ${from}'s Class teacher, ${to}'s Class teacher and the family are told. A move can't be taken back from this page.`,
    /** For a later day: a plan, which Rahat makes at five past midnight in India that day (migration 20261222215000). */
    sureLater: (child: string, from: string, to: string, day: string) =>
      `${child} stays in ${from} until then. Rahat moves ${child} to ${to} and its groups at the start of ${day}, and ${from}'s Class teacher, ${to}'s Class teacher and the family are told. Until then the move can be called off here.`,
    /** What the move does to the child's groups, worked out by the database before Confirm (the office release's A4). */
    checking: "Checking which groups change…",
    checkFailed: "Rahat couldn't check which groups change.",
    checkAgain: "Try again",
    leaves: (child: string, day: string) => `From ${day}, ${child} leaves these groups:`,
    joins: (child: string, day: string) => `From ${day}, ${child} joins these groups:`,
    /** A group the child joins only from a later day: one they were ticked into from then, which the move follows. */
    joinsLater: (group: string, day: string) => `${group}, from ${day}`,
    same: (child: string) => `${child}'s groups stay as they are.`,
    withoutGroup: (subjects: string[], child: string, to: string) =>
      subjects.length === 1
        ? `${subjects[0]} stays among ${child}'s subjects with no group in ${to} yet. The office can give ${child} one.`
        : `${subjects.slice(0, -1).join(", ")} and ${subjects[subjects.length - 1]} stay among ${child}'s subjects with no group in ${to} yet. The office can give ${child} one for each.`,
    confirm: "Confirm move",
    plan: "Plan move",
    moving: "Saving…",
    cancel: "Cancel",
    /** Under the record's Class and Section, for everyone, while a move recorded ahead or planned waits for its day. */
    pending: (to: string, day: string) => `Moves to ${to} from ${day}`,
    /** Beside a planned move a run could not make yet: the database's reason, and that Rahat tries again. */
    notYet: (hint: string | null, from: string) =>
      `Rahat couldn't make this move yet: ${
        hint === "place_would_strand_attendance"
          ? `attendance was already marked in ${from} that day. Rahat tries again every hour, and the move starts from the day it goes through.`
          : hint === "membership_would_strand_marks"
            ? "the child has marks in a test held that day or later. Ask the teacher to correct the mark, or call the move off."
            : hint === "membership_has_undated_marks"
              ? "the child has a mark in a test with no date yet. Ask the teacher to give the test its date."
              : "the database refused it. Rahat tries again every hour."
      }`,
    /** A plan called off, said for 30 days after (CALLED_OFF_SHOWN_DAYS), with the reason the database kept. */
    calledOff: (to: string, day: string, reason: string) =>
      `The move${to ? ` to ${to}` : ""} planned for ${day} was called off${
        reason === "left"
          ? ": the child's leaving is recorded."
          : reason === "place_changed"
            ? `: the child's ${t.Section} changed before that day.`
            : reason === "section_gone"
              ? `: that ${t.Section} was removed.`
              : reason === "year_ended"
                ? ": the school year ended first."
                : "."
      }`,
    /** Calling off a waiting plan, for whoever could plan it; it asks first. */
    callOff: "Call off",
    callOffSure: (child: string, to: string, day: string, from: string) => `Call off ${child}'s move to ${to} on ${day}? ${child} stays in ${from}.`,
    keep: "Keep move",
    callingOff: "Calling off…",
    errors: {
      day: `Choose the first day in the new ${t.Section}.`,
      past: "That day has passed. Open the record again to move the child from today.",
      ahead: "Choose a day within the next 60 days.",
      section: `Choose the ${t.Section} to move to.`,
      rollTooLong: `Keep the roll number to ${FIELD_LIMITS.rollNo} characters.`,
      notPlaced: `This child has no ${t.Section} today to move from.`,
      dated: "This child's place already has a last day: a move or a leaving is recorded. Open the record again to see it.",
      sameClass: `Choose another ${t.Section} of the same ${t.Class} this school year.`,
      tooEarly: "This child's place began today. A move can be made from tomorrow.",
      afterSession: "That day is after this school year ends. Choose an earlier day.",
      attendanceAfter: `Attendance is already marked for this child in the old ${t.Section} today. Move the child tomorrow morning, before attendance is taken.`,
      marksAfter: "The child has marks in a test held today or later. Move the child after that test, or ask the teacher to correct the mark first.",
      marksUndated: "The child has a mark in a test with no date yet. Ask the teacher to give the test its date first.",
      notAllowed: `Only whoever places children in these ${t.Sections} moves a child: the teacher the admin gave the Section allotment job for this ${t.Class}, or the admin.`,
      signIn: "Your sign-in has ended. Sign in again, then try once more.",
      tryAgain: "Rahat couldn't record the move just now. Try again in a moment.",
      dayTurned: "That day is today now. Open the record again and choose the day once more.",
      settled: "This move is already made or called off. Open the record again to see it.",
      planned: "A move for this child was planned while this page was open. Open the record again to see it.",
    },
  };
}

/**
 * The words of "Admitted by mistake?" on a child's record (#575): the office
 * takes back an admission it entered in error, and the record then says so.
 * The limits are lib/admissions/entered-in-error.ts's and the database's.
 */
export const ERROR_COPY = {
  heading: "Admitted by mistake?",
  intro: (child: string, days: number) =>
    `If ${child} was admitted by mistake, such as the wrong child or the wrong Class, take the admission back here. You can for ${days} days after admitting, or any time before ${child}'s first day, while no register or mark has been recorded for ${child}.`,
  open: "Take back…",
  note: "What happened",
  noteHint: "Optional, for example \"Meant her twin, Kavya\". It is kept with the record.",
  does: (child: string, place: string | null) => [
    place ? `${child} comes off ${place} at once and is on no register.` : `${child} comes off the school's lists at once.`,
    `${child}'s admission number is free to give again.`,
    `If ${child} came from an application, it goes back to the step it was accepted from, so you can decide it again.`,
    place
      ? `The family's details stay on record, but the family no longer sees ${child} on Rahat. Rahat emails ${place}'s Class teacher a short correction. It does not write to the family: please tell them yourself.`
      : `The family's details stay on record, but the family no longer sees ${child} on Rahat. Rahat does not write to the family: please tell them yourself.`,
  ],
  sure: "This can't be undone. To admit the child after it, admit them again.",
  yes: "Take back",
  working: "Taking back…",
  cancel: "Cancel",
  tag: "admission entered in error",
  was: (child: string, day: string, by: string | null) =>
    `${child}'s admission was entered in error and taken back on ${day}${by ? ` by ${by}` : ""}. ${child} is on no register, and the family no longer sees ${child} on Rahat.`,
  number: (admissionNo: string) => `Admission number ${admissionNo} went back to the school to give again.`,
  wrong: (note: string) => `What went wrong: ${note}`,
  errors: {
    notAdmitted: "This child has no admission to take back.",
    hasHistory: "This child has an earlier admission, has moved Section or has a place for another session too, so the admission can't be taken back. Record them as leaving instead.",
    tooLate: "An admission can be taken back for 7 days after it was entered, or before the child's first day. Record the child as leaving instead.",
    hasAttendance: "A register has already been marked for this child, so the admission can't be taken back. Record them as leaving instead.",
    hasMarks: "Marks have been entered for this child, so the admission can't be taken back. Record them as leaving instead.",
    note: "Keep what went wrong to 400 characters.",
    notAllowed: "Only whoever admits children (the office) takes back an admission.",
    signIn: "Your sign-in has ended. Sign in again, then try once more.",
    tryAgain: "Rahat couldn't take it back just now. Try again in a moment.",
  },
};

/**
 * The "In an emergency" box at the top of a child's page (the memory page
 * plan, DB1; Harsh, 14 December 2026): what any member of staff needs when
 * they reach a hurt or unwell child, from child_emergency_card() (migration
 * 20261214020000). Every member of staff of the school sees it; the health
 * notes stay in the Health part, for the staff who care for the child.
 */
export type EmergencyCard = {
  blood_group: string | null;
  conditions: string | null;
  allergies: string | null;
  contact_name: string | null;
  contact_relation: string | null;
  contact_phone: string | null;
  /** His regular medicines and the family's two emergency contacts besides the parents (20261222110000). */
  medicines?: string | null;
  emergency_contacts?: unknown;
};

export const EMERGENCY_COPY = {
  heading: "In an emergency",
  hint: (child: string) => `For any member of staff helping ${child} when hurt or unwell.`,
  bloodGroup: "Blood group",
  conditions: "Conditions",
  allergies: "Allergies",
  contact: "Main contact",
  medicines: "Medicines",
  alsoCall: "Emergency contacts",
};

/** "Ravi Mehta (Uncle), 9811111111": one person to call, as the box names them. */
function callLine(name: string, relation: string | null, phone: string | null): string {
  return `${name.trim()} (${relationWord(relation)})${phone ? `, ${phone}` : ""}`;
}

/** The family's emergency contacts from the card's list, in their order; anything malformed is left out. */
function emergencyContacts(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((e) => {
    const c = e as { full_name?: unknown; relation?: unknown; phone?: unknown };
    if (typeof c?.full_name !== "string" || c.full_name.trim() === "") return [];
    return [callLine(c.full_name, typeof c.relation === "string" ? c.relation : null, typeof c.phone === "string" ? c.phone : null)];
  });
}

/**
 * The box's rows: "Meera Mehta (Mother), 9800000001" for the contact; an
 * empty field stays empty, shown as a dash. Medicines and the family's own
 * emergency contacts (one per line) follow, as the family keeps them
 * (the families-own-details plan, reading 7; audit F-025).
 */
export function emergencyRows(card: EmergencyCard): { label: string; value: string | null }[] {
  const contact = card.contact_name ? callLine(card.contact_name, card.contact_relation, card.contact_phone) : null;
  const others = emergencyContacts(card.emergency_contacts);
  return [
    { label: EMERGENCY_COPY.bloodGroup, value: card.blood_group },
    { label: EMERGENCY_COPY.conditions, value: card.conditions },
    { label: EMERGENCY_COPY.allergies, value: card.allergies },
    { label: EMERGENCY_COPY.contact, value: contact },
    { label: EMERGENCY_COPY.medicines, value: card.medicines ?? null },
    { label: EMERGENCY_COPY.alsoCall, value: others.length > 0 ? others.join("\n") : null },
  ];
}

/**
 * The words of the Health part of a child's page (the families-own-details
 * plan, P3; audit F-002 b, F-003): his standing facts, which the family and
 * the medical room keep, and the dated notes whoever reads his health adds.
 */
export const HEALTH_COPY = {
  heading: "Health",
  nothing: "Nothing recorded yet.",
  keptBy: "The family and the medical room keep these up to date.",
  facts: {
    blood_group: "Blood group",
    conditions: "Conditions",
    allergies: "Allergies",
    medicines: "Medicines",
    notes: "Notes",
  },
  datedNotes: "Dated notes",
  noNotes: "No dated notes yet.",
  noteLabel: "Note",
  noteHint: "What happened and when, such as \"Inhaler used at 10:40 on 3 December\". It can't be changed once added.",
  addNote: "Add note",
  change: "Change",
  save: "Save",
  cancel: "Cancel",
  /** "Ms Joseph, 3 Dec, 10:40 am" under a note. */
  byLine: (name: string, when: string) => `${name}, ${when}`,
  errors: {
    notAllowed: "Only the medical room records a child's health here; the family records it from their page.",
    noteNotAllowed: "You can't add a note to this child's health.",
    bloodGroup: "Pick a blood group from the list.",
    tooLong: "Write at most 500 letters.",
    note: "Write a note, up to 500 letters.",
    tryAgain: "Couldn't save right now. Try again in a moment.",
    signIn: "Sign in again.",
  },
} as const;

/** The words of the child's visits to the medical room, under his health (ChildVisits.tsx; Harsh, 22 December 2026). */
export const VISITS_COPY = {
  heading: "Medical room",
  /** Also said to a parent on the staff, who does not read a visit kept from the family. */
  none: "No visits to show.",
  earlier: "Earlier visits",
  given: (what: string) => `Given: ${what}`,
  /** "Ms Joseph, 22 Dec, 10:40 am": who wrote it, and when the child came. */
  byLine: (name: string, when: string) => `${name}, ${when}`,
} as const;

/**
 * The words of the family's details on a child's page, for the staff the
 * access rule reaches (the families-own-details plan, P2b): what the family
 * keeps and changes from their own page, read here and never changed here
 * (audit F-001 c; docs/school-architecture.md, "A child's personal details
 * are the family's").
 */
export const FAMILY_DETAILS_COPY = {
  personal: "Personal details",
  dateOfBirth: "Date of birth",
  aadhaar: "Aadhaar",
  address: "Address",
  pan: (pan: string) => `PAN ${pan}`,
  bloodGroup: (group: string) => `Blood group ${group}`,
  changes: "Changes by the family",
  changesHint: "The family keeps these details and changes them from their own page. Newest first.",
  noChanges: "The family hasn't changed anything yet.",
  was: "Was: ",
  removed: "Removed",
};

/** One line of "Changes by the family". */
export type FamilyChangeLine = { id: string; what: string; was: string | null; by: string };

/**
 * The family's changes, newest first, in the same words as the family's own
 * page ("Allergies: Peanuts and dust", "Was: Peanuts", "Updated by Sunita
 * Mehta (mother), 3 January"). Each row comes from child_detail_changes(),
 * which already leaves out what the person may not read.
 */
export function familyChangeLines(
  rows: readonly { id: string; field: string; guardian_id: string | null; position: number | null; old_value: string | null; new_value: string | null; changed_by_name: string; changed_by_relation: string | null; changed_at: string }[],
  parents: readonly { guardian_id: string; full_name: string }[],
  today: string,
): FamilyChangeLine[] {
  const named = parents.map((p) => ({ id: p.guardian_id, name: p.full_name }));
  return rows.map((r) => {
    const change = { field: r.field, parentId: r.guardian_id, position: r.position };
    return {
      id: r.id,
      what: `${changeLabel(change, named)}: ${r.new_value ? valueShown(r.field, r.new_value) : FAMILY_DETAILS_COPY.removed}`,
      was: r.old_value ? `${FAMILY_DETAILS_COPY.was}${valueShown(r.field, r.old_value)}` : null,
      by: updatedBy({ byName: r.changed_by_name, byRelation: r.changed_by_relation, at: r.changed_at }, today),
    };
  });
}

/** Whether the family agreed that the school keeps the child's record in Rahat (docs/parents-consent.md). */
export const CONSENT_COPY = {
  heading: "Consent",
  hint: "Whether the family agreed that the school keeps this record in Rahat. Only a parent can change an answer.",
  waiting: "Not answered",
  earlier: "Earlier",
} as const;

/** The way to the child's fees page, for whoever keeps fees and the admin (docs/fees.md, part 9). */
export const FEES_LINK_COPY = {
  label: "Fees",
  open: "Open",
  aria: (child: string) => `Open ${child}'s fees`,
};

/**
 * Whether the family has confirmed the child's details this session, and the
 * office's ask to check one detail (the families plan, P5, reading 4; audit
 * F-009 a, F-005 a). Unconfirmed blocks nothing: it only asks the family.
 */
export const CONFIRM_COPY = {
  heading: "Confirmation",
  hint: "The family confirms these details each session, and again when the school asks or an official form needs them.",
  askedFor: "Needed for: ",
  openChecks: "Asked to check",
  /** "Address, asked by Mrs Gupta" */
  checkLine: (label: string, by: string) => `${label}, asked by ${by}`,
  ask: "Ask family",
  askHint: "The family finds it in their Waiting for you until they confirm the details. Changing the child's own detail answers it too; a parent's or an emergency contact's waits for them to confirm.",
  field: "Detail",
  note: "Note",
  noteHint: "What looks wrong, if you know. At most 200 letters.",
  /** Every detail at once, before a trip, say: the family confirms them all again. */
  every: "Every detail",
  reason: "Reason",
  reasonHint: "Why you ask, such as \"Trip to Jaipur on 10 Jan\". At most 120 letters. The family sees it.",
  send: "Send",
  cancel: "Cancel",
  errors: {
    field: "Pick the detail to check.",
    note: "A note is at most 200 letters.",
    reason: "A reason is at most 120 letters.",
    notAllowed: "You can't ask this family to check a detail.",
    tryAgain: "Couldn't send right now. Try again in a moment.",
    signIn: "Sign in again.",
  },
} as const;
