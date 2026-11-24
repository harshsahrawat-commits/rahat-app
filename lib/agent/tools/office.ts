/**
 * The office's work on applications and parents' sign-ins (the Rahat bar,
 * pull request 12, its first part; docs/admissions.md, steps 6, 7, 9 and 9a):
 * the school's applications with how many stand at each step, one
 * application with everything the family sent and its history, a child's
 * parents with whether each signs in, and three cards: moving an application
 * one step, recording an admission test result (Classes IX and XI), and giving
 * one of a child's parents their sign-in, or correcting it.
 *
 * "How many new applications for Class VIII?" reads; "Put Vihaan Mehta on
 * the waiting list" proposes a card, "Move Vihaan Mehta's application to
 * Waiting list", which changes nothing until the person presses Approve
 * (lib/agent/changes/office.ts and ./office-run.ts in that folder).
 *
 * Who may do what is the pages' own rule, asked first so Rahat says plainly
 * when this is not the person's work rather than reading back the empty
 * answer the database's row rules give: the school's admin and whoever holds
 * "admit children" (pupils.admit) read applications and parents' sign-ins;
 * only whoever holds "admit children" decides (the owner, 5 October 2026),
 * and the admin holds it too since #1025 (my_codes), so the admin decides as
 * well; "The admin only sees" is left for an admin whose codes lack it. Every
 * read and every change still runs under the person's own sign-in, so the
 * database has the last word.
 *
 * Accepting an application (pull request 12, its second part) proposes the
 * card "Accept Anaya Kapoor and admit": the Section with the most free seats
 * unless the person named one, the next admission number unless they gave
 * one, today, the family linked to any parent the school already has, and
 * "is this a different child?" asked first when one with the same name and
 * date of birth is on the register, as the accept page asks. The entry-level
 * claims, lists, offers and families' questions are in ./entry-level.ts.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import type { ParentOnRecord, SignInState } from "@/lib/admissions/parent-sign-in-state";
import { ACCEPTS_FROM, childName, hasAdmissionTest, likelyDuplicates, NEXT_STEPS, readApplications, receivedAt, STATUSES, type Status } from "@/lib/admissions/applications";
import { readKnownParents, type KnownParent } from "@/lib/admissions/known-parents";
import { readAdmitContext } from "@/lib/admissions/read";
import { suggestSection } from "@/lib/admissions/sections";
import { EMAIL_REGEX } from "@/lib/contact";
import { formatDate } from "@/lib/dates";
import { can } from "@/lib/permissions/check";
import { readData } from "@/lib/supabase/read-guard";
import { admitCopy } from "@/app/[school]/students/admit/copy";
import { searchChildren } from "@/app/[school]/students/read";
import { DEFAULT_TERMS } from "@/lib/terms";
import { CARD_WAITING } from "../cards";
import { Acceptance, acceptTitle, ACCEPT_TOOL, ApplicationMove, moveTitle, moveUndoes, MOVE_TOOL, ParentSignIn, SIGN_IN_TOOL, signInTitle, STATUS_WORDS, TestResult, TEST_RESULT_TOOL, testResultTitle } from "../changes/office";
import { whereInWords } from "./children";
import { findSection, type StaffToolContext } from "./context";
import type { AnyRahatTool, PageLink, RahatTool } from "./shape";

/** The newest applications one read lists. */
export const APPLICATIONS_SHOWN = 25;

export type OfficeClass = { id: string; name: string; shortName: string; standardLevel: number | null };

export type OfficeApplication = {
  id: string;
  reference: string;
  kind: "application" | "waiting_list";
  status: Status;
  child: string;
  firstName: string;
  lastName: string | null;
  dateOfBirth: string;
  classId: string;
  className: string;
  standardLevel: number | null;
  sessionId: string;
  session: string;
  submittedAt: string;
  ageOutsideRule: boolean;
  contact: { name: string; phone: string | null } | null;
  documents: number;
};

export type ApplicationDetail = {
  gender: string;
  address: string;
  locality: string | null;
  pincode: string;
  firstTimeInSchool: boolean;
  previousSchool: string | null;
  previousBoard: string | null;
  previousClass: string | null;
  previousResult: string | null;
  stream: string | null;
  testResult: string | null;
  admittedChildId: string | null;
  entryLevel: boolean;
  people: { relation: string; name: string; phone: string | null; email: string | null; mainContact: boolean; chosenForSignIn: boolean }[];
  history: { at: string; from: Status | null; to: Status | null; testResult: string | null; isTestResult: boolean; note: string | null; by: string | null }[];
};

export type OfficeChild = { id: string; name: string; admissionNo: string | null; where: string };

/** What accepting an application needs, as its accept page reads it. */
export type AcceptContext = {
  /** An entry-level application, admitted from its lists with the originals seen. */
  entryLevel: boolean;
  people: { id: string; name: string; email: string | null; forSignIn: boolean }[];
  /** The parents the school already has with the same email or phone, linked as the page does by default. */
  known: KnownParent[];
  /** The application's Class's Sections in its session, with their seats and next roll number. */
  sections: { id: string; label: string; capacity: number | null; children: number; nextRoll: string }[];
  suggestedAdmissionNo: string | null;
};

/** A child already on the register with the same name and date of birth, or the same admission number (possible_same_child). */
export type SameChild = { id: string; name: string; admissionNo: string | null; place: string | null; sameNumber: boolean };

export type OfficeReads = {
  /** The school's Classes. */
  classes(ctx: StaffToolContext): Promise<OfficeClass[]>;
  /** Every application of the school, newest first (the office's list, readApplications). */
  applications(ctx: StaffToolContext, classes: readonly OfficeClass[]): Promise<OfficeApplication[]>;
  /** What the application's page shows of one, or null when it is gone. */
  detail(ctx: StaffToolContext, applicationId: string): Promise<ApplicationDetail | null>;
  /** The children on the register a name or admission number matches (the Students page's search). */
  children(ctx: StaffToolContext, search: string): Promise<{ children: OfficeChild[]; more: boolean }>;
  /** A child's parents with their sign-in's state (the child's record). */
  parents(ctx: StaffToolContext, studentId: string): Promise<ParentOnRecord[]>;
  /** What accepting this application needs (the accept page's reads). */
  acceptContext(ctx: StaffToolContext, app: OfficeApplication): Promise<AcceptContext>;
  /** The children on the register this one might be (possible_same_child). */
  sameChildren(ctx: StaffToolContext, name: string, dateOfBirth: string, admissionNo: string): Promise<SameChild[]>;
};

const isStatus = (s: string | null): s is Status => s !== null && (STATUSES as readonly string[]).includes(s);

export const REAL_OFFICE_READS: OfficeReads = {
  async classes(ctx) {
    const rows = readData(await ctx.db.from("class_levels").select("id, name, short_name, standard_level").eq("school_id", ctx.schoolId).order("sort_order")) ?? [];
    return rows.map((c) => ({ id: c.id, name: c.name, shortName: c.short_name, standardLevel: c.standard_level }));
  },
  async applications(ctx, classes) {
    const [rows, sessionRows] = await Promise.all([
      readApplications(ctx.db, ctx.schoolId),
      ctx.db.from("academic_sessions").select("id, name").eq("school_id", ctx.schoolId),
    ]);
    const sessions = new Map((readData(sessionRows) ?? []).map((s) => [s.id, s.name]));
    const byId = new Map(classes.map((c) => [c.id, c]));
    return rows.map((r) => ({
      id: r.id,
      reference: r.reference,
      kind: r.kind,
      status: r.status,
      child: childName(r),
      firstName: r.first_name,
      lastName: r.last_name,
      dateOfBirth: r.date_of_birth,
      classId: r.class_level_id,
      className: byId.get(r.class_level_id)?.name ?? "",
      standardLevel: byId.get(r.class_level_id)?.standardLevel ?? null,
      sessionId: r.session_id,
      session: sessions.get(r.session_id) ?? "",
      submittedAt: r.submitted_at,
      ageOutsideRule: r.age_outside_rule,
      contact: r.contact,
      documents: r.documents,
    }));
  },
  async detail(ctx, applicationId) {
    const app = readData(
      await ctx.db
        .from("admission_applications")
        .select(
          "id, gender, address, locality, pincode, first_time_in_school, previous_school, previous_board, previous_class, previous_result, stream, test_result, student_id, entry_scheme_id",
        )
        .eq("id", applicationId)
        .eq("school_id", ctx.schoolId)
        .maybeSingle(),
    );
    if (!app) return null;
    const [peopleRows, stepRows] = await Promise.all([
      ctx.db
        .from("admission_application_people")
        .select("relation, guardian_relation, full_name, phone, email, is_primary, for_sign_in")
        .eq("application_id", applicationId)
        .eq("school_id", ctx.schoolId),
      ctx.db
        .from("admission_application_steps")
        .select("action, from_status, to_status, note, by_staff_id, created_at")
        .eq("application_id", applicationId)
        .eq("school_id", ctx.schoolId)
        .order("created_at")
        .order("id"),
    ]);
    const people = readData(peopleRows) ?? [];
    const steps = readData(stepRows) ?? [];
    const staffIds = [...new Set(steps.map((s) => s.by_staff_id).filter((x): x is string => Boolean(x)))];
    const names = new Map<string, string>();
    if (staffIds.length > 0) {
      for (const s of readData(await ctx.db.from("staff").select("id, full_name").in("id", staffIds)) ?? []) if (s.full_name) names.set(s.id, s.full_name);
    }
    return {
      gender: app.gender,
      address: app.address,
      locality: app.locality,
      pincode: app.pincode,
      firstTimeInSchool: app.first_time_in_school,
      previousSchool: app.previous_school,
      previousBoard: app.previous_board,
      previousClass: app.previous_class,
      previousResult: app.previous_result,
      stream: app.stream,
      testResult: app.test_result,
      admittedChildId: app.student_id,
      entryLevel: app.entry_scheme_id !== null,
      people: people
        .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
        .map((p) => ({
          relation: p.relation === "guardian" && p.guardian_relation ? p.guardian_relation : p.relation,
          name: p.full_name,
          phone: p.phone,
          email: p.email,
          mainContact: p.is_primary,
          chosenForSignIn: p.for_sign_in,
        })),
      history: steps.map((s) => ({
        at: s.created_at,
        from: isStatus(s.from_status) ? s.from_status : null,
        to: isStatus(s.to_status) ? s.to_status : null,
        isTestResult: s.action === "test_result",
        testResult: s.action === "test_result" ? s.note : null,
        note: s.action === "status" ? s.note : null,
        by: s.by_staff_id ? (names.get(s.by_staff_id) ?? "a former member of staff") : null,
      })),
    };
  },
  async children(ctx, search) {
    const found = await searchChildren({ supabase: ctx.db, schoolId: ctx.schoolId }, search, ctx.today);
    return { children: found.children.map((c) => ({ id: c.id, name: c.name, admissionNo: c.admissionNo, where: whereInWords(c.place) })), more: found.more };
  },
  async parents(ctx, studentId) {
    // Loaded when asked: it reads each sign-in's address with the secret key,
    // a server-only module the registry's tests never load.
    const { readParentsOnRecord } = await import("@/lib/admissions/parent-sign-in-state");
    return readParentsOnRecord(ctx.db, ctx.schoolId, studentId);
  },
  async acceptContext(ctx, app) {
    const [appRow, peopleRows, admit] = await Promise.all([
      ctx.db.from("admission_applications").select("entry_scheme_id").eq("id", app.id).eq("school_id", ctx.schoolId).maybeSingle(),
      ctx.db.from("admission_application_people").select("id, full_name, phone, email, for_sign_in").eq("application_id", app.id).eq("school_id", ctx.schoolId),
      readAdmitContext({ supabase: ctx.db, schoolId: ctx.schoolId }),
    ]);
    const people = readData(peopleRows) ?? [];
    const known = await readKnownParents(ctx.db, ctx.schoolId, people.map((p) => ({ id: p.id, phone: p.phone, email: p.email })));
    return {
      entryLevel: (readData(appRow)?.entry_scheme_id ?? null) !== null,
      people: people.map((p) => ({ id: p.id, name: p.full_name, email: p.email, forSignIn: p.for_sign_in })),
      known,
      sections: admit.sections
        .filter((x) => x.classLevelId === app.classId && x.sessionId === app.sessionId)
        .map((x) => ({ id: x.id, label: x.label, capacity: x.capacity, children: x.children, nextRoll: x.nextRoll })),
      suggestedAdmissionNo: admit.suggestedAdmissionNo,
    };
  },
  async sameChildren(ctx, name, dateOfBirth, admissionNo) {
    const rows = readData(await ctx.db.rpc("possible_same_child", { p_school_id: ctx.schoolId, p_full_name: name, p_date_of_birth: dateOfBirth, p_admission_no: admissionNo })) ?? [];
    return rows.map((m) => ({ id: m.student_id, name: m.full_name, admissionNo: m.admission_no, place: m.place, sameNumber: m.same_number }));
  },
};

/** Who reads applications and parents' sign-ins: the admin, and whoever holds "admit children" (the pages' gate). */
export const readsAdmissions = (ctx: StaffToolContext) => ctx.who.admin || can(ctx.who, "pupils.admit");
/** Who decides: whoever holds "admit children", the admin included since #1025 (my_codes). */
export const decidesAdmissions = (ctx: StaffToolContext) => can(ctx.who, "pupils.admit");

export const OFFICE_REFUSALS = {
  notOffice: { notForThisPerson: "Applications and parents' sign-ins are for the school's admin and the staff who admit children. This person is neither." },
  adminOnlySees: { notProposed: "The office decides on applications and gives parents their sign-ins; as the admin, this person can see them but not change them." },
} as const;

const fold = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
const squash = (s: string) => fold(s).join("");

/** The applications the person meant: by reference, or by every word they gave starting a word of the child's name. */
export function applicationsNamed<T extends Pick<OfficeApplication, "reference" | "child">>(rows: readonly T[], asked: string): T[] {
  const key = squash(asked);
  if (key.length === 0) return [];
  const byReference = rows.filter((r) => squash(r.reference) === key || squash(r.reference) === `adm${key}`);
  if (byReference.length > 0) return byReference;
  const words = fold(asked);
  return rows.filter((r) => {
    const name = fold(r.child);
    return words.every((w) => name.some((n) => n.startsWith(w)));
  });
}

/** The Class the person named: its name or short name whatever the spacing or case ("Class VIII", "8"), or its standard's number. */
export function classNamed<T extends OfficeClass>(classes: readonly T[], asked: string): T | null {
  const key = squash(asked);
  const found = classes.filter(
    (c) => squash(c.name) === key || squash(c.shortName) === key || `class${squash(c.shortName)}` === key || (c.standardLevel !== null && (key === String(c.standardLevel) || key === `class${c.standardLevel}`)),
  );
  return found.length === 1 ? found[0]! : null;
}

const day = (iso: string) => formatDate(iso);

/** A Section's seats as the accept page words them: "31 of 35", or "31 children" when none are recorded. */
const SEATS = admitCopy(DEFAULT_TERMS).admission.seats;

/**
 * The button under an answer about one application, to its own page, where
 * the office's presses are (Accept, the next steps): as a parent's answer
 * carries "Open Aarav's results" (#623). The page's gate is the read's own.
 */
export function applicationButton(slug: string, app: Pick<OfficeApplication, "id" | "child">): PageLink {
  const name = app.child.length <= 50 ? app.child : `${app.child.slice(0, 49).trimEnd()}…`;
  return { href: `/${slug}/admissions/${encodeURIComponent(app.id)}`, title: `Open ${name}'s application` };
}

/** One line per application, as the office's list shows it. */
function listed(r: OfficeApplication, duplicates: ReadonlySet<string>) {
  return {
    reference: r.reference,
    child: r.child,
    class: r.className,
    session: r.session,
    status: STATUS_WORDS[r.status],
    ...(r.kind === "waiting_list" ? { from: "the waiting-list form" } : {}),
    received: receivedAt(r.submittedAt),
    ...(r.contact ? { mainContact: r.contact.name, phone: r.contact.phone } : {}),
    documents: r.documents,
    ...(duplicates.has(r.id) ? { possibleDuplicate: true } : {}),
    ...(r.ageOutsideRule ? { outsideTheAgeRule: true } : {}),
  };
}

/**
 * Where an application stands and what can happen to it next, as a person
 * says them, for the one application read whole: the step's label ("New")
 * read back as "It is New" (#616, and again in the wording set on 9
 * November 2026), and the next steps as a list of labels. The list of
 * applications keeps the labels, which are the office list's own filters.
 */
const STANDS: Record<Status, string> = {
  submitted: "is new: it has come in, and the office has not moved it on yet",
  under_review: "is under review",
  waiting_list: "is on the waiting list",
  offered: "has been offered a seat",
  accepted: "has been accepted, and the child admitted",
  declined: "was declined",
  withdrawn: "was withdrawn",
};
const NEXT_SAID: Record<Status, string> = {
  submitted: "put back as new",
  under_review: "put under review",
  waiting_list: "moved to the waiting list",
  offered: "offered a seat, which emails the family",
  accepted: "accepted",
  declined: "declined, which emails the family",
  withdrawn: "marked withdrawn, when the family no longer wants a place",
};

/** "Which Anaya?": the applications a name fits, for the model to ask the person. */
const choices = (rows: readonly OfficeApplication[]) => rows.map((r) => `${r.child}, ${r.className}, ${r.session}, ${STATUS_WORDS[r.status]} (${r.reference})`);

const SIGN_IN_WORDS: Record<SignInState, (child: string, at: string | null) => string> = {
  none: () => "does not sign in to Rahat",
  pending: (child) => `signs in to Rahat, and hasn't confirmed ${child} is their child yet`,
  confirmed: (child, at) => `signs in to Rahat, and confirmed ${child}${at ? ` on ${day(at)}` : ""}`,
  denied: (child, at) => `said${at ? ` on ${day(at)}` : ""} that ${child} isn't their child: check the email with the family`,
};

export function officeTools(ctx: StaffToolContext, reads: OfficeReads = REAL_OFFICE_READS): AnyRahatTool[] {
  /** The one application the person named, or what to hand back instead. */
  async function oneApplication(asked: string): Promise<{ app: OfficeApplication } | { output: unknown; line: string }> {
    const classes = await reads.classes(ctx);
    const found = applicationsNamed(await reads.applications(ctx, classes), asked);
    if (found.length === 1) return { app: found[0]! };
    if (found.length === 0) return { output: { notFound: `No application matches "${asked}". Ask for the child's name as the family wrote it, or the reference.` }, line: "No such application" };
    return { output: { several: `More than one application matches "${asked}". Ask the person which.`, applications: choices(found) }, line: "Several applications match" };
  }

  const applications: RahatTool<{ status: Status | null; className: string | null; search: string | null }> = {
    name: "applications",
    does: "read",
    description:
      "The school's applications and waiting-list entries from its QR form, as the office's list shows them, newest first: how many stand at each step, and each one's reference, child, Class, session, step, when it came in, main contact, how many documents arrived, and whether it looks like a duplicate or falls outside the age rule. The steps are submitted (New), under_review, waiting_list, offered (Seat offered), accepted, declined and withdrawn. Only for the school's admin and the staff who admit children.",
    input: z.object({
      status: z.enum(STATUSES).nullable().describe("Only the applications at this step, or null for all"),
      className: z.string().trim().min(1).max(40).nullable().describe('Only this Class\'s, as the school names it ("Class VIII"), or null'),
      search: z.string().trim().min(1).max(80).nullable().describe("A child's name, part of it, or a reference, or null"),
    }),
    async run({ status, className, search }) {
      if (!readsAdmissions(ctx)) return { output: OFFICE_REFUSALS.notOffice, line: "Not this person's work" };
      const classes = await reads.classes(ctx);
      let rows = await reads.applications(ctx, classes);
      const duplicates = likelyDuplicates(rows.map((r) => ({ id: r.id, first_name: r.firstName, last_name: r.lastName, date_of_birth: r.dateOfBirth })));
      if (className) {
        const klass = classNamed(classes, className);
        if (!klass) return { output: { notFound: `No Class called "${className}".`, classes: classes.map((c) => c.name) }, line: "No such Class" };
        rows = rows.filter((r) => r.classId === klass.id);
      }
      if (search) rows = applicationsNamed(rows, search);
      const counts = Object.fromEntries(STATUSES.map((s) => [STATUS_WORDS[s], rows.filter((r) => r.status === s).length]).filter(([, n]) => n !== 0));
      const shown = status ? rows.filter((r) => r.status === status) : rows;
      if (rows.length === 0) return { output: { none: "No applications match." }, line: "No applications" };
      return {
        output: {
          byStep: counts,
          ...(status ? { atThisStep: shown.length } : { total: rows.length }),
          applications: shown.slice(0, APPLICATIONS_SHOWN).map((r) => listed(r, duplicates)),
          ...(shown.length > APPLICATIONS_SHOWN ? { olderNotListed: shown.length - APPLICATIONS_SHOWN } : {}),
        },
        line: `${shown.length} ${shown.length === 1 ? "application" : "applications"}`,
      };
    },
  };

  const application: RahatTool<{ application: string }> = {
    name: "application",
    does: "read",
    description:
      "One application, as its page shows it: the child's details, the family with their phones and emails, who is the main contact and whose email gets the sign-in, how many documents arrived, its history of steps with who took each, the admission test result for Classes IX and XI, and the steps the office can take next. Only for the school's admin and the staff who admit children.",
    input: z.object({ application: z.string().trim().min(1).max(80).describe("The child's name as the family wrote it, part of it, or the reference") }),
    async run({ application: asked }) {
      if (!readsAdmissions(ctx)) return { output: OFFICE_REFUSALS.notOffice, line: "Not this person's work" };
      const one = await oneApplication(asked);
      if (!("app" in one)) return one;
      const { app } = one;
      const d = await reads.detail(ctx, app.id);
      if (!d) return { output: { notFound: "That application is no longer there." }, line: "No such application" };
      const next = NEXT_STEPS[app.status];
      return {
        output: {
          reference: app.reference,
          stands: `${app.child}'s application ${STANDS[app.status]}.`,
          ...(app.kind === "waiting_list" ? { from: "the waiting-list form" } : {}),
          child: { name: app.child, dateOfBirth: app.dateOfBirth, gender: d.gender, ...(app.ageOutsideRule ? { outsideTheAgeRule: true } : {}) },
          class: app.className,
          session: app.session,
          ...(d.stream ? { stream: d.stream } : {}),
          received: receivedAt(app.submittedAt),
          home: [d.address, d.locality, d.pincode].filter(Boolean).join(", "),
          schooling: d.firstTimeInSchool
            ? "first time in school"
            : [d.previousSchool, d.previousBoard, d.previousClass && `Class ${d.previousClass}`, d.previousResult].filter(Boolean).join(", "),
          family: d.people,
          documents: app.documents,
          history: d.history.map((h) => ({
            on: receivedAt(h.at),
            did: h.isTestResult ? (h.testResult ? `Test result: ${h.testResult}` : "Test result cleared") : h.from && h.to ? `${STATUS_WORDS[h.from]} to ${STATUS_WORDS[h.to]}` : "a step",
            ...(h.note ? { note: h.note } : {}),
            ...(h.by ? { by: h.by } : {}),
          })),
          ...(hasAdmissionTest(app.standardLevel) ? { testResult: d.testResult ?? "not recorded" } : {}),
          ...(app.status === "accepted"
            ? { admitted: "This child has been admitted. Their parents' sign-ins are on the child's record." }
            : {
                canNextBe: next.map((s) => NEXT_SAID[s]),
                accepting: "Accepting and admitting the child is done on the application's page.",
              }),
          ...(d.entryLevel ? { entryLevel: "An entry-level application: its claims and lists are on the Entry level pages." } : {}),
        },
        line: `${app.child}'s application`,
        links: [applicationButton(ctx.slug, app)],
      };
    },
  };

  /** The one child the person named, or what to hand back instead. */
  async function oneChild(asked: string): Promise<{ child: OfficeChild } | { output: unknown; line: string }> {
    const found = await reads.children(ctx, asked);
    const exact = found.children.filter((c) => squash(c.name) === squash(asked) || (c.admissionNo !== null && squash(c.admissionNo) === squash(asked)));
    const pick = found.children.length === 1 ? found.children : exact.length === 1 ? exact : [];
    if (pick.length === 1) return { child: pick[0]! };
    if (found.children.length === 0) return { output: { notFound: `No child on the register matches "${asked}".` }, line: "No such child" };
    return {
      output: { several: `More than one child matches "${asked}". Ask the person which.`, children: found.children.map((c) => [c.name, c.where, c.admissionNo && `admission no. ${c.admissionNo}`].filter(Boolean).join(", ")) },
      line: "Several children match",
    };
  }

  const parentSignIns: RahatTool<{ child: string }> = {
    name: "parent_sign_ins",
    does: "read",
    description:
      "A child's parents as the child's record shows them: each one's relation, the email on record, whether they sign in to Rahat and with which address, and whether they have confirmed the child is theirs. Only for the school's admin and the staff who admit children.",
    input: z.object({ child: z.string().trim().min(1).max(80).describe("The child's name, part of it, or admission number") }),
    async run({ child: asked }) {
      if (!readsAdmissions(ctx)) return { output: OFFICE_REFUSALS.notOffice, line: "Not this person's work" };
      const one = await oneChild(asked);
      if (!("child" in one)) return one;
      const { child } = one;
      const parents = await reads.parents(ctx, child.id);
      if (parents.length === 0) return { output: { child: child.name, none: `No parent is on ${child.name}'s record.` }, line: "No parents on record" };
      return {
        output: {
          child: child.name,
          where: child.where,
          parents: parents.map((p) => ({
            name: p.name,
            ...(p.relation ? { relation: p.relation } : {}),
            ...(p.isPrimary ? { mainContact: true } : {}),
            emailOnRecord: p.email,
            ...(p.signsIn && p.signInEmail ? { signsInWith: p.signInEmail } : {}),
            signIn: SIGN_IN_WORDS[p.state](child.name, p.at),
          })),
        },
        line: `${parents.length} ${parents.length === 1 ? "parent" : "parents"} of ${child.name}`,
      };
    },
  };

  const moveApplication: RahatTool<{ application: string; to: Status; note: string | null }> = {
    name: MOVE_TOOL,
    does: "draft",
    description: [
      "Proposes, as a card, moving an application one step: to under_review, waiting_list, offered (a seat has opened), declined or withdrawn (the family no longer wants a place), or back to under_review to reopen one that was declined or withdrawn. It changes nothing: the person presses Approve, Edit or Decline.",
      "A decline and a seat offered email the family at once, and the card says so. note is a note for the family on a decline, which the email carries, or a note for the history otherwise; only what the person said, else null.",
      "Accepting and admitting the child is done on the application's page. When it answers with several applications, ask the person which.",
    ].join(" "),
    input: z.object({
      application: z.string().trim().min(1).max(80).describe("The child's name as the family wrote it, part of it, or the reference"),
      to: z.enum(["under_review", "waiting_list", "offered", "declined", "withdrawn"]),
      note: z.string().trim().min(1).max(500).nullable(),
    }),
    async run({ application: asked, to, note }) {
      if (!readsAdmissions(ctx)) return { output: OFFICE_REFUSALS.notOffice, line: "Not this person's work" };
      if (!decidesAdmissions(ctx)) return { output: OFFICE_REFUSALS.adminOnlySees, line: "The admin only sees" };
      const one = await oneApplication(asked);
      if (!("app" in one)) return one;
      const { app } = one;
      if (app.status === to) return { output: { notProposed: `${app.child}'s application is already at ${STATUS_WORDS[to]}.` }, line: "Already there" };
      if (!NEXT_STEPS[app.status].includes(to)) {
        return {
          output: {
            notProposed:
              app.status === "accepted"
                ? `${app.child}'s application is accepted: the child is admitted.`
                : `From ${STATUS_WORDS[app.status]} an application goes only to: ${NEXT_STEPS[app.status].map((s) => STATUS_WORDS[s]).join(", ")}.`,
          },
          line: "Not a step from there",
        };
      }
      const checked = ApplicationMove.safeParse({ applicationId: app.id, reference: app.reference, child: app.child, className: app.className, session: app.session, from: app.status, to, note });
      if (!checked.success) return { output: { notProposed: "This step could not be put on a card." }, line: "Nothing to propose" };
      const proposal = checked.data;
      return {
        output: { waiting: CARD_WAITING, application: `${app.child} (${app.reference})`, from: STATUS_WORDS[app.status], to: STATUS_WORDS[to] },
        line: `Card waiting: ${STATUS_WORDS[app.status]} to ${STATUS_WORDS[to]} for ${app.reference}`,
        card: { tool: MOVE_TOOL, title: moveTitle(proposal), proposal, cannotUndo: !moveUndoes(app.status, to) },
      };
    },
  };

  const recordTestResult: RahatTool<{ application: string; result: string | null }> = {
    name: TEST_RESULT_TOOL,
    does: "draft",
    description:
      "Proposes, as a card, recording the admission test result of a Class IX or XI application, in the person's own words (\"Passed, 72%\"), or clearing it with null. It changes nothing: the person presses Approve, Edit or Decline. When it answers with several applications, ask the person which.",
    input: z.object({
      application: z.string().trim().min(1).max(80).describe("The child's name as the family wrote it, part of it, or the reference"),
      result: z.string().trim().min(1).max(200).nullable().describe("The result as the person gave it, or null to clear it"),
    }),
    async run({ application: asked, result }) {
      if (!readsAdmissions(ctx)) return { output: OFFICE_REFUSALS.notOffice, line: "Not this person's work" };
      if (!decidesAdmissions(ctx)) return { output: OFFICE_REFUSALS.adminOnlySees, line: "The admin only sees" };
      const one = await oneApplication(asked);
      if (!("app" in one)) return one;
      const { app } = one;
      if (!hasAdmissionTest(app.standardLevel)) return { output: { notProposed: `Only Classes IX and XI hold an admission test; ${app.child} applied for ${app.className}.` }, line: "No admission test" };
      const d = await reads.detail(ctx, app.id);
      if (!d) return { output: { notFound: "That application is no longer there." }, line: "No such application" };
      const tidy = result === null ? null : result.replace(/\s+/g, " ").trim();
      if ((d.testResult ?? null) === tidy) return { output: { notProposed: tidy ? `The test result is already "${tidy}".` : "There is no test result to clear." }, line: "Nothing to change" };
      const checked = TestResult.safeParse({ applicationId: app.id, reference: app.reference, child: app.child, className: app.className, session: app.session, before: d.testResult, result: tidy });
      if (!checked.success) return { output: { notProposed: "This result could not be put on a card." }, line: "Nothing to propose" };
      return {
        output: { waiting: CARD_WAITING, application: `${app.child} (${app.reference})` },
        line: `Card waiting: a test result for ${app.reference}`,
        card: { tool: TEST_RESULT_TOOL, title: testResultTitle(app.child), proposal: checked.data, cannotUndo: false },
      };
    },
  };

  const giveSignIn: RahatTool<{ child: string; parent: string; email: string | null }> = {
    name: SIGN_IN_TOOL,
    does: "draft",
    description: [
      "Proposes, as a card, giving one of a child's parents their Rahat sign-in for an email, as the child's record does: a parent who has none gets one; one who signs in with a wrong address has it corrected; and since one parent signs in for a child, any other parent of the child who signs in lets go, which the card says. A welcome email goes to the address at once, so it cannot be undone.",
      "parent is the parent's name or their relation (mother, father). email is the address the person gave, or null to use the one on the parent's record. It changes nothing until the person presses Approve. When it answers with several children or parents, ask the person which.",
    ].join(" "),
    input: z.object({
      child: z.string().trim().min(1).max(80).describe("The child's name, part of it, or admission number"),
      parent: z.string().trim().min(1).max(80).describe("The parent's name, or their relation to the child"),
      email: z.string().trim().max(254).nullable(),
    }),
    async run({ child: asked, parent: who, email }) {
      if (!readsAdmissions(ctx)) return { output: OFFICE_REFUSALS.notOffice, line: "Not this person's work" };
      if (!decidesAdmissions(ctx)) return { output: OFFICE_REFUSALS.adminOnlySees, line: "The admin only sees" };
      const one = await oneChild(asked);
      if (!("child" in one)) return one;
      const { child } = one;
      const parents = await reads.parents(ctx, child.id);
      if (parents.length === 0) return { output: { notProposed: `No parent is on ${child.name}'s record. Add the family on the child's record first.` }, line: "No parents on record" };
      const words = fold(who);
      const byRelation = parents.filter((p) => p.relation !== null && squash(p.relation) === squash(who));
      const byName = parents.filter((p) => {
        const name = fold(p.name);
        return words.every((w) => name.some((n) => n.startsWith(w)));
      });
      const matched = byRelation.length > 0 ? byRelation : byName;
      if (matched.length !== 1) {
        return {
          output: {
            notProposed: matched.length === 0 ? `No parent of ${child.name} matches "${who}".` : `More than one parent of ${child.name} matches "${who}". Ask the person which.`,
            parents: parents.map((p) => `${p.name}${p.relation ? ` (${p.relation})` : ""}`),
          },
          line: matched.length === 0 ? "No such parent" : "Several parents match",
        };
      }
      const target = matched[0]!;
      const address = (email ?? target.email ?? "").trim().toLowerCase();
      if (!address) return { output: { notProposed: `${target.name} has no email on record. Ask the person for the address.` }, line: "No email to give" };
      if (!EMAIL_REGEX.test(address)) return { output: { notProposed: `"${address}" doesn't look like an email address.` }, line: "Not an email" };
      if (target.signsIn && target.signInEmail?.toLowerCase() === address) return { output: { notProposed: `${target.name} already signs in with ${address}.` }, line: "Already signs in" };
      const checked = ParentSignIn.safeParse({
        studentId: child.id,
        child: child.name,
        guardianId: target.guardianId,
        parent: target.name,
        relation: target.relation,
        email: address,
        signsInWith: target.signsIn ? target.signInEmail : null,
        movesFrom: parents.filter((p) => p.guardianId !== target.guardianId && p.signsIn).map((p) => p.name),
      });
      if (!checked.success) return { output: { notProposed: "This sign-in could not be put on a card." }, line: "Nothing to propose" };
      return {
        output: { waiting: CARD_WAITING, parent: target.name, child: child.name, email: address },
        line: `Card waiting: a sign-in for ${target.name}`,
        card: { tool: SIGN_IN_TOOL, title: signInTitle(target.name), proposal: checked.data, cannotUndo: true },
      };
    },
  };

  type AcceptAsk = { application: string; section: string | null; notPlacedYet: boolean; admissionNo: string | null; admittedOn: string | null; notTheSameChild: boolean };

  const acceptApplication: RahatTool<AcceptAsk> = {
    name: ACCEPT_TOOL,
    does: "draft",
    description: [
      "Proposes, as a card, accepting an application and admitting the child, as its accept page does: into the Class applied for, in the Section the person named (or, with section null, the one with the most free seats, as the page suggests; or none with notPlacedYet), with the admission number the person gave (or, with null, the next one Rahat suggests), admitted today unless they gave a day. The family is linked to any parent the school already has. It changes nothing until the person presses Approve, and then the parent gets their sign-in with a welcome email and the Class teacher is told. For 30 minutes afterwards Undo takes the admission back as entered in error and Rahat emails the Class teacher of the child's Section a short correction; the family's email cannot be called back, so tell the person to let the family know themselves.",
      "When it answers that a child with the same name and date of birth is already on the register, tell the person who, and ask whether this is a different child; only if they say so, propose again with notTheSameChild true. When it answers with several applications, ask which. An entry-level child is admitted from the lists on the application's page.",
    ].join(" "),
    input: z.object({
      application: z.string().trim().min(1).max(80).describe("The child's name as the family wrote it, part of it, or the reference"),
      section: z.string().trim().min(1).max(40).nullable().describe('The Section\'s label ("8-A"), or null for the suggested one'),
      notPlacedYet: z.boolean().describe("true only when the person said not to place the child in a Section yet"),
      admissionNo: z.string().trim().min(1).max(30).nullable().describe("The admission number the person gave, or null for Rahat's suggestion"),
      admittedOn: z.iso.date().nullable().describe("YYYY-MM-DD when the person gave a day, else null for today"),
      notTheSameChild: z.boolean().describe("true only after the person said this child is not the one on the register Rahat named"),
    }),
    async run({ application: asked, section, notPlacedYet, admissionNo, admittedOn, notTheSameChild }) {
      if (!readsAdmissions(ctx)) return { output: OFFICE_REFUSALS.notOffice, line: "Not this person's work" };
      if (!decidesAdmissions(ctx)) return { output: OFFICE_REFUSALS.adminOnlySees, line: "The admin only sees" };
      const one = await oneApplication(asked);
      if (!("app" in one)) return one;
      const { app } = one;
      if (app.status === "accepted") return { output: { notProposed: `${app.child} has already been admitted from this application.` }, line: "Already admitted" };
      const from = app.status;
      // The statuses an application is accepted from, as accept_admission_application holds them.
      if (!ACCEPTS_FROM.includes(from)) {
        return { output: { notProposed: `${app.child}'s application is ${STATUS_WORDS[from].toLowerCase()}. To accept it, reopen it first.` }, line: "Reopen it first" };
      }
      const at = await reads.acceptContext(ctx, app);
      if (at.entryLevel) return { output: { notProposed: "An entry-level child is admitted from the lists, on the application's own page, where the office ticks the originals it has seen." }, line: "Admitted from the lists" };

      let place: AcceptContext["sections"][number] | null = null;
      if (!notPlacedYet) {
        if (section) {
          const found = findSection(at.sections, section);
          if (!found) {
            return { output: { notProposed: `${app.className} has no Section called "${section}" in ${app.session}.`, sections: at.sections.map((x) => x.label) }, line: "No such Section" };
          }
          place = at.sections.find((x) => x.id === found.id)!;
        } else {
          const suggested = suggestSection(at.sections);
          place = at.sections.find((x) => x.id === suggested) ?? null;
        }
      }
      const number = (admissionNo ?? at.suggestedAdmissionNo ?? "").trim();
      if (!number) return { output: { notProposed: "Rahat has no admission number to suggest. Ask the person for one." }, line: "Which admission number?" };
      const day = admittedOn ?? ctx.today;

      const same = await reads.sameChildren(ctx, app.child, app.dateOfBirth, number);
      const byNumber = same.find((c) => c.sameNumber);
      if (byNumber) return { output: { notProposed: `Admission number ${number} is already ${byNumber.name}'s. Ask the person for another, or leave it to Rahat's suggestion.` }, line: "Admission number taken" };
      if (same.length > 0 && !notTheSameChild) {
        return {
          output: {
            notProposed: "A child with the same name and date of birth is already on the register. Ask the person whether this is a different child.",
            children: same.map((c) => [c.name, c.place, c.admissionNo && `admission no. ${c.admissionNo}`].filter(Boolean).join(", ")),
          },
          line: "The same child?",
        };
      }

      const signInPerson = at.people.find((p) => p.forSignIn && p.email) ?? null;
      const checked = Acceptance.safeParse({
        applicationId: app.id,
        reference: app.reference,
        from,
        fullName: app.child,
        dateOfBirth: app.dateOfBirth,
        classLevelId: app.classId,
        className: app.className,
        session: app.session,
        sectionId: place?.id ?? null,
        sections: at.sections.map((x) => ({ id: x.id, label: x.label, seats: SEATS(x.children, x.capacity) })),
        admissionNo: number,
        rollNo: place ? place.nextRoll : null,
        admittedOn: day,
        links: at.known.map((k) => ({ personId: k.personId, guardianId: k.guardianId, name: k.name })),
        differentFrom: same.map((c) => ({ id: c.id, name: c.name, place: c.place })),
        signIn: signInPerson ? { name: signInPerson.name, email: signInPerson.email!, joins: at.known.some((k) => k.personId === signInPerson.id && k.signsIn) } : null,
      });
      if (!checked.success) return { output: { notProposed: "This admission could not be put on a card." }, line: "Nothing to propose" };
      return {
        output: { waiting: CARD_WAITING, application: `${app.child} (${app.reference})`, into: place ? place.label : `${app.className}, not placed yet`, admissionNo: number },
        line: `Card waiting: admit ${app.reference} into ${place ? place.label : app.className}`,
        card: { tool: ACCEPT_TOOL, title: acceptTitle(app.child), proposal: checked.data, cannotUndo: false },
      };
    },
  };

  return [acceptApplication, application, applications, giveSignIn, moveApplication, parentSignIns, recordTestResult];
}
