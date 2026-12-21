/**
 * The words of the "Parent's sign-in" part of a child's record
 * (docs/admissions.md, step 9a): who signs in to Rahat for the child, and the
 * office correcting the email, giving the sign-in to the other parent, or
 * taking it away. Kept apart from the component so a test can read them.
 */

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
    saveTake: "Remove sign-in",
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
  intro: (child: string) =>
    `When ${child} leaves, record the last day and why. ${child}'s place ends that day; nothing is deleted, and the family still sees ${child} on Rahat.`,
  record: "Record leaving",
  lastDay: "Last day",
  reason: "Reason",
  reasonHint: "As the transfer certificate should say it, for example \"Family moving to Pune\".",
  sure: (child: string) => `This ends ${child}'s place and admission on that day. It can't be undone from this page.`,
  recordYes: "Record it",
  recording: "Recording…",
  cancel: "Cancel",
  /** "leaves" up to and including the last day, when the child is still at school, and "left" from the day after (#1026). Days are yyyy-mm-dd. */
  left: (child: string, lastDay: string, today: string, day: string) =>
    lastDay >= today ? `${child} leaves the school on ${day}.` : `${child} left the school on ${day}.`,
  leftReason: (reason: string) => `Reason: ${reason}`,
  recorded: "Recorded. Make the certificate below when you are ready.",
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
  },
  errors: {
    day: "Choose the last day at school.",
    ahead: "That day is more than two months away. Record leaving nearer the time.",
    reason: "Write why the child is leaving, in up to 200 characters.",
    notAdmitted: "This child's leaving is already recorded.",
    tooEarly: "That day is before the child's place or admission began. Choose a later day.",
    placeAfter: "The child has a place in a Section starting after that day. Choose a later day, or ask the admin about that place.",
    marksAfter: "The child has marks in a test held after that day. Choose a later day, or ask the teacher to correct the mark first.",
    marksUndated: "The child has a mark in a test with no date yet, in a group they joined after that day. Choose a later day, or ask the teacher to correct the mark first.",
    notAllowed: "Only whoever admits children (the office) records a child leaving.",
    signIn: "Your sign-in has ended. Sign in again, then try once more.",
    tryAgain: "Rahat couldn't record it just now. Try again in a moment.",
  },
};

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
};

export const EMERGENCY_COPY = {
  heading: "In an emergency",
  hint: (child: string) => `For any member of staff helping ${child} when hurt or unwell.`,
  bloodGroup: "Blood group",
  conditions: "Conditions",
  allergies: "Allergies",
  contact: "Main contact",
};

/** The box's rows: "Meera Mehta (Mother), 9800000001" for the contact; an empty field stays empty, shown as a dash. */
export function emergencyRows(card: EmergencyCard): { label: string; value: string | null }[] {
  const contact = card.contact_name
    ? `${card.contact_name.trim()} (${relationWord(card.contact_relation)})${card.contact_phone ? `, ${card.contact_phone}` : ""}`
    : null;
  return [
    { label: EMERGENCY_COPY.bloodGroup, value: card.blood_group },
    { label: EMERGENCY_COPY.conditions, value: card.conditions },
    { label: EMERGENCY_COPY.allergies, value: card.allergies },
    { label: EMERGENCY_COPY.contact, value: contact },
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
