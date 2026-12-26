/**
 * The office's changes on applications and parents' sign-ins (the Rahat bar,
 * pull request 12; docs/admissions.md, steps 7, 9 and 9a): moving an
 * application one step, recording an admission test result, and giving one of
 * a child's parents their Rahat sign-in. Each is carried out by the page's own
 * action once the person presses Approve (./office-run.ts).
 *
 * Decision 2 of docs/rahat-bar.md: an email already sent cannot be called back,
 * and the card says so before the tap. So a decline, a seat offered and a
 * parent's sign-in (each emails the family at once) cannot be undone, and
 * nor can a move the office's own steps cannot walk back (an application
 * marked under review never returns to New). A move that can walk back, and
 * a test result, have Undo.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { NEXT_STEPS, STATUSES, type Status } from "@/lib/admissions/applications";
import { EMAIL_REGEX } from "@/lib/contact";
import type { TeacherTold } from "@/lib/admissions/teacher-told";
import { formatDate } from "@/lib/dates";
import { dayInWords } from "../cards";
import type { ChangeSpec } from "./spec";

export const MOVE_TOOL = "move_application";
export const TEST_RESULT_TOOL = "record_test_result";
export const SIGN_IN_TOOL = "give_parent_sign_in";

/** The statuses as the office reads them (app/[school]/admissions/copy.ts). */
export const STATUS_WORDS: Record<Status, string> = {
  submitted: "New",
  under_review: "Under review",
  waiting_list: "Waiting list",
  offered: "Seat offered",
  accepted: "Accepted",
  declined: "Declined",
  withdrawn: "Withdrawn",
};

/** The moves that email the family once saved (app/actions/admission-decisions.ts). */
export const EMAILS_FAMILY: readonly Status[] = ["declined", "offered"];

/**
 * Whether Rahat can undo a move: only when it emailed nobody, and the
 * office's own steps lead straight back (decide_admission_application,
 * NEXT_STEPS), with no email on the way back either.
 */
export function moveUndoes(from: Status, to: Status): boolean {
  return !EMAILS_FAMILY.includes(to) && !EMAILS_FAMILY.includes(from) && NEXT_STEPS[to].includes(from);
}

const Words = (max: number) => z.string().trim().min(1).max(max);
const Id = z.guid();

/** Which application, in the words the card reads: the child, the Class and session, and the reference. */
const Which = {
  applicationId: Id,
  reference: Words(20),
  child: Words(170),
  className: Words(40),
  session: Words(40),
};

export const ApplicationMove = z
  .object({
    ...Which,
    from: z.enum(STATUSES),
    to: z.enum(STATUSES),
    /** For a decline, a note for the family, which the email carries; otherwise a note on the application's history. */
    note: z.string().trim().max(500).nullable(),
  })
  .refine((m) => NEXT_STEPS[m.from].includes(m.to), { message: "not a step the office takes from there" });
export type ApplicationMove = z.infer<typeof ApplicationMove>;

/** The card's title: "Decline Anaya Kapoor's application". */
export function moveTitle(m: Pick<ApplicationMove, "child" | "from" | "to">): string {
  if (m.to === "declined") return `Decline ${m.child}'s application`;
  if (m.to === "offered") return `Offer ${m.child} a seat`;
  if (m.to === "withdrawn") return `Mark ${m.child}'s application withdrawn`;
  if (m.to === "under_review" && (m.from === "declined" || m.from === "withdrawn")) return `Reopen ${m.child}'s application`;
  return `Move ${m.child}'s application to ${STATUS_WORDS[m.to]}`;
}

const which = (w: { child: string; className: string; session: string; reference: string }) => `${w.child}, ${w.className}, ${w.session} (${w.reference})`;

export const moveChange: ChangeSpec<ApplicationMove> = {
  tool: MOVE_TOOL,
  title: "Move an application",
  schema: ApplicationMove,
  lines: (m) => [
    which(m),
    `From ${STATUS_WORDS[m.from]} to ${STATUS_WORDS[m.to]}`,
    ...(m.note ? [m.to === "declined" ? `Note for the family: ${m.note}` : `Note: ${m.note}`] : []),
    // The words of the application's own page, app/[school]/admissions/[applicationId]/copy.ts.
    ...(m.to === "declined" ? ["The family gets a plain email at once saying the school can't offer a place, with the note if there is one."] : []),
    ...(m.to === "offered" ? ["The family gets an email at once that a seat has opened, asking them to contact the office with their reference."] : []),
    ...(m.to === "withdrawn" ? ["No email is sent."] : []),
  ],
  fields: (m) => [
    {
      key: "note",
      label: m.to === "declined" ? "Family note" : "Note",
      kind: "text",
      optional: true,
      hint: m.to === "declined" ? "The email carries it. Leave it empty for none." : "Kept on the application's history. Leave it empty for none.",
    },
  ],
};

/** "Declined Anaya Kapoor's application, and emailed the family", at most 300 characters. */
export function moveSummary(m: Pick<ApplicationMove, "child" | "from" | "to">, email: { emailedTo: string | null; emailFailed: boolean }): string {
  const did =
    m.to === "declined"
      ? `Declined ${m.child}'s application`
      : m.to === "offered"
        ? `Offered ${m.child} a seat`
        : m.to === "withdrawn"
          ? `Marked ${m.child}'s application withdrawn`
          : m.to === "under_review" && (m.from === "declined" || m.from === "withdrawn")
            ? `Reopened ${m.child}'s application`
            : `Moved ${m.child}'s application to ${STATUS_WORDS[m.to]}`;
  const tail = !EMAILS_FAMILY.includes(m.to) ? "" : email.emailedTo ? `, and emailed ${email.emailedTo}` : ", but the email couldn't be sent: tell the family yourself";
  const line = did + tail;
  return line.length <= 300 ? line : `${line.slice(0, 299)}…`;
}

export const TestResult = z.object({
  ...Which,
  /** The result as it stood, put back by Undo; null when there was none. */
  before: z.string().trim().min(1).max(200).nullable(),
  /** The result to record; null clears it. */
  result: z.string().trim().min(1).max(200).nullable(),
});
export type TestResult = z.infer<typeof TestResult>;

export const testResultChange: ChangeSpec<TestResult> = {
  tool: TEST_RESULT_TOOL,
  title: "Record the admission test result",
  schema: TestResult,
  lines: (t) => [which(t), t.result ? `Test result: ${t.result}` : "Clears the test result", ...(t.before ? [`It was: ${t.before}`] : [])],
  fields: [{ key: "result", label: "Test result", kind: "text", optional: true, hint: "Leave it empty to clear the result." }],
};

export const testResultTitle = (child: string) => `Record ${child}'s admission test result`;

export function testResultSummary(t: Pick<TestResult, "child" | "result">): string {
  const line = t.result ? `Recorded ${t.child}'s admission test result: ${t.result}` : `Cleared ${t.child}'s admission test result`;
  return line.length <= 300 ? line : `${line.slice(0, 299)}…`;
}

export const ParentSignIn = z.object({
  studentId: Id,
  child: Words(170),
  guardianId: Id,
  parent: Words(170),
  /** Father, mother, guardian, or the guardian's own word; null when the record names none. */
  relation: z.string().trim().min(1).max(60).nullable(),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .regex(EMAIL_REGEX, "an email address"),
  /** The address the parent signs in with now, when they do. */
  signsInWith: z.string().trim().max(254).nullable(),
  /** The child's other parents who sign in today, who let go: one parent signs in for a child. */
  movesFrom: z.array(Words(170)).max(5),
});
export type ParentSignIn = z.infer<typeof ParentSignIn>;

const parentWords = (p: Pick<ParentSignIn, "parent" | "relation" | "child">) => `${p.parent}${p.relation ? ` (${p.relation})` : ""}, parent of ${p.child}`;

export const signInChange: ChangeSpec<ParentSignIn> = {
  tool: SIGN_IN_TOOL,
  title: "Give a parent their sign-in",
  schema: ParentSignIn,
  lines: (p) => [
    parentWords(p),
    p.signsInWith ? `Signs in with ${p.email} from now on, in place of ${p.signsInWith}` : `Gets a Rahat sign-in for ${p.email}`,
    ...(p.movesFrom.length > 0 ? [`${p.movesFrom.join(" and ")} will no longer sign in for ${p.child}: one parent signs in for a child`] : []),
    "A welcome email goes to that address at once.",
  ],
  fields: [{ key: "email", label: "Email", kind: "text", hint: "The address the parent will sign in with." }],
};

export const signInTitle = (parent: string) => `Give ${parent} their sign-in`;

export function signInSummary(p: Pick<ParentSignIn, "parent" | "child">, done: { email: string; emailed: boolean; movedFrom: string[] }): string {
  const moved = done.movedFrom.length > 0 ? `, moved from ${done.movedFrom.join(" and ")}` : "";
  const mail = done.emailed ? ", and emailed them" : ", but the welcome email couldn't be sent: tell the family how to sign in yourself";
  const line = `Gave ${p.parent} the sign-in for ${p.child} with ${done.email}${moved}${mail}`;
  return line.length <= 300 ? line : `${line.slice(0, 299)}…`;
}

export const ACCEPT_TOOL = "accept_application";

const Place = z.object({ id: Id, label: Words(60), seats: z.string().trim().max(60) });

export const Acceptance = z
  .object({
    applicationId: Id,
    reference: Words(20),
    /** The status the card was proposed at, so two people can't accept at once. */
    from: z.enum(["submitted", "under_review", "waiting_list", "offered"]),
    /** The child's name as it will be recorded. */
    fullName: Words(120),
    dateOfBirth: z.iso.date(),
    classLevelId: Id,
    className: Words(40),
    session: Words(40),
    /** The Section the child is placed in; null: admitted into the Class, not placed yet. */
    sectionId: Id.nullable(),
    /** The Class's Sections in the application's session, for Edit. */
    sections: z.array(Place).max(40),
    admissionNo: Words(30),
    /** Only with a Section; null leaves it empty. */
    rollNo: z.string().trim().min(1).max(10).nullable(),
    admittedOn: z.iso.date(),
    /** The family's people linked to the parent the school already has, as the page does by default. */
    links: z.array(z.object({ personId: Id, guardianId: Id, name: Words(170) })).max(3),
    /** The children on the register with the same name and date of birth, whom the person said this one is not. */
    differentFrom: z.array(z.object({ id: Id, name: Words(170), place: z.string().trim().max(80).nullable() })).max(10),
    /** Who gets the sign-in and the welcome email, as the family chose on the form. */
    signIn: z.object({ name: Words(170), email: z.string().trim().max(254), joins: z.boolean() }).nullable(),
  })
  .refine((a) => a.sectionId === null || a.sections.some((s) => s.id === a.sectionId), { message: "a Section of the Class" })
  .refine((a) => a.sectionId !== null || a.rollNo === null, { message: "a roll number needs a Section" });
export type Acceptance = z.infer<typeof Acceptance>;

const sectionOf = (a: Pick<Acceptance, "sectionId" | "sections">) => a.sections.find((s) => s.id === a.sectionId) ?? null;

/**
 * What the accept card says of its Undo (decision 2 of docs/rahat-bar.md,
 * #575): Undo ends the admission as entered in error and the Class teacher
 * of the child's Section is emailed a correction (the owner, 20 November
 * 2026); the family's email cannot be called back, which the card says
 * before the tap and after. A child placed in no Section has no Class
 * teacher to write to, so that card promises no correction. What became of
 * the correction is known only once Undo has run: `corrected` is said under
 * the card at that tap, and `undone`, which the card keeps for good, claims
 * no email either way.
 */
export const ACCEPT_WORDS = {
  undo: "Undo, for 30 minutes afterwards, takes the admission back as entered in error, and Rahat emails the Section's Class teacher a short correction. The family's email will already have gone and can't be called back.",
  undoNotPlaced:
    "Undo, for 30 minutes afterwards, takes the admission back as entered in error. The family's email will already have gone and can't be called back.",
  undone:
    "Undone. The admission was taken back as entered in error, and the application is back where it stood. The family's email can't be called back, so please tell the family yourself.",
  // The same two sentences for a family that chose no email for a sign-in: no email went, so none is spoken of (#907).
  undoNoEmail: "Undo, for 30 minutes afterwards, takes the admission back as entered in error, and Rahat emails the Section's Class teacher a short correction.",
  undoNotPlacedNoEmail: "Undo, for 30 minutes afterwards, takes the admission back as entered in error.",
  corrected: {
    sent: "The Class teacher was emailed a short correction.",
    no_class_teacher: "The Section has no Class teacher at work yet, so nobody was emailed a correction.",
    not_sent: "Couldn't email the Class teacher a correction. Tell them another way.",
  } satisfies Record<TeacherTold, string>,
} as const;

export const acceptChange: ChangeSpec<Acceptance> = {
  tool: ACCEPT_TOOL,
  title: "Accept and admit",
  schema: Acceptance,
  lines: (a) => {
    const section = sectionOf(a);
    return [
      `${a.fullName}, born ${formatDate(a.dateOfBirth)}, into ${a.className}, ${section ? section.label : "not placed in a Section yet"}, ${a.session} (${a.reference})`,
      `Admission number ${a.admissionNo}${section && a.rollNo ? `, roll number ${a.rollNo}` : ""}, admitted on ${dayInWords(a.admittedOn)}`,
      ...a.links.map((l) => `${l.name}: the record the school already has is used, so this parent isn't recorded twice`),
      ...a.differentFrom.map((c) => `Not the same child as ${c.name}${c.place ? ` (${c.place})` : ""}, as you said`),
      a.signIn
        ? a.signIn.joins
          ? `${a.signIn.name} already signs in to Rahat: ${a.fullName} joins that sign-in, and an email goes to them at once`
          : `${a.signIn.name} gets a Rahat sign-in for ${a.signIn.email}, with a welcome email at once`
        : "The family chose no email for a sign-in: give one later on the child's record",
      ...(section ? [`${section.label}'s Class teacher is told of the new child.`] : []),
      section
        ? a.signIn
          ? ACCEPT_WORDS.undo
          : ACCEPT_WORDS.undoNoEmail
        : a.signIn
          ? ACCEPT_WORDS.undoNotPlaced
          : ACCEPT_WORDS.undoNotPlacedNoEmail,
    ];
  },
  undone: ACCEPT_WORDS.undone,
  fields: (a) => [
    { key: "fullName", label: "Child's name", kind: "text", hint: "As it will be recorded." },
    { key: "admissionNo", label: "Admission number", kind: "text" },
    {
      key: "sectionId",
      label: "Section",
      kind: "choice",
      optional: true,
      options: [...a.sections.map((s) => ({ value: s.id, label: s.seats ? `${s.label} · ${s.seats}` : s.label })), { value: "", label: "Not placed yet" }],
    },
    { key: "rollNo", label: "Roll number", kind: "text", optional: true, hint: "Leave it empty for none." },
    { key: "admittedOn", label: "Admitted on", kind: "date" },
  ],
};

export const acceptTitle = (child: string) => `Accept ${child} and admit`;

export function acceptSummary(
  a: Pick<Acceptance, "fullName" | "admissionNo" | "sectionId" | "sections" | "className">,
  signIn: { ok: true; email: string; emailed: boolean; kind: "created" | "existing" } | { ok: false; error: string },
  teacher: TeacherTold | null = null,
): string {
  const section = sectionOf(a);
  const into = section ? section.label : `${a.className}, not placed yet`;
  const mail = !signIn.ok
    ? `; the parent's sign-in couldn't be given: ${signIn.error}`
    : signIn.emailed
      ? `, and emailed ${signIn.email} the sign-in`
      : "; the welcome email couldn't be sent: tell the family how to sign in yourself";
  // The Class teacher's new-child email, said only when it didn't go (#324).
  const told =
    teacher === "not_sent"
      ? "; the Class teacher couldn't be emailed: tell them another way"
      : teacher === "no_class_teacher"
        ? "; the Section has no Class teacher at work yet, so nobody was emailed about the child"
        : "";
  const line = `Admitted ${a.fullName} into ${into}, admission number ${a.admissionNo}${mail}${told}`;
  return line.length <= 300 ? line : `${line.slice(0, 299)}…`;
}
