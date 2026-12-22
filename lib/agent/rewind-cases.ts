/**
 * The rewind run's cases (./rewind.ts holds the rule and the report;
 * ./rewind.live.test.ts runs them): one for every kind of card Rahat can
 * propose, at the seeded dev school (supabase/seed.sql), as the person who
 * would ask for it. Each names the proposing tool's call the stand-in model
 * makes, what the person typed (the register card takes only children the
 * person named, #631), and the change a colleague, or the person on the
 * screen, makes between the Approve and the Undo: always through the screen's
 * own action or the database function its button calls, under that person's
 * own sign-in, so the database decides exactly as for them.
 *
 * The cases run in this order, each from where the one before left the
 * school, so a name the colleague's scenario leaves behind is never one a
 * later case asks for; `tidy` puts back what a case leaves, through the same
 * actions, where a later case needs it.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import type { Database } from "@/lib/supabase/database.types";
import type { PlantedApplication } from "./planted";
import type { Leaves, RewindCall, RewindSeat } from "./rewind";

/** What a case's colleague step is handed. */
export type RewindHelpers = {
  slug: string;
  schoolId: string;
  /** That person's own sign-in. */
  db(who: RewindSeat): Promise<SupabaseClient<Database>>;
  /** Runs one of the screens' own server actions as that person. */
  act<T>(who: RewindSeat, run: () => Promise<T>): Promise<T>;
  /** A read on the local database, for finding a row's id. */
  sql<T extends Record<string, unknown>>(text: string, values?: unknown[]): Promise<T[]>;
  /** Signs that person in afresh at their next step: after a card that ended their sign-ins. */
  forget(who: RewindSeat): void;
};

export type Colleague = { who: RewindSeat; does: string; again?: RewindCall; change(h: RewindHelpers, after: Record<string, unknown>): Promise<void> };

export type RewindCase = {
  /** The card it carries out (rahat_cards.tool). */
  kind: string;
  /** Which of two cases of one kind this is, when the kind has two. */
  variant?: string;
  who: RewindSeat;
  /** What the person typed. */
  words: string;
  call: RewindCall;
  /** The card for the colleague's scenarios, when the first one cannot be proposed twice. */
  again?: RewindCall;
  /** The card says it cannot be undone: carried out once, and its Undo must be refused. */
  cannotUndo?: true;
  /**
   * Who changes the record between the Approve and the Undo, and how, one
   * scenario each, each on a card of its own (`again`); `after` is the change
   * step's record of what Rahat did.
   */
  colleague?: Colleague | readonly Colleague[];
  /** Puts back what the case left, for the cases after it: run last, whatever happened. */
  tidy?(h: RewindHelpers): Promise<void>;
  /** Plants what the card needs and the seed does not hold, as the seed writes its own (h.sql runs as the local database's owner). */
  prepare?(h: RewindHelpers): Promise<void>;
  /**
   * What Undo leaves on purpose, and why: a column that records the Undo
   * itself ("who marked it and when"), or a row kept as history by design
   * (a skill's versions). Anything else Undo leaves fails the case.
   */
  leaves?: Leaves;
  /**
   * Records outside the school's own tables that the card changes, read
   * beside them for this case only: a person's sign-ins, which Supabase Auth
   * keeps. The query returns each row with its id.
   */
  outside?: { table: string; query: string };
};

const ok = <T extends { ok: boolean; error?: string }>(what: string, r: T): T => {
  if (!r.ok) throw new Error(`${what}: ${r.error ?? "refused"}`);
  return r;
};
const one = async <T extends Record<string, unknown>>(h: RewindHelpers, text: string, values: unknown[] = []): Promise<T> => {
  const rows = await h.sql<T>(text, values);
  if (rows.length !== 1) throw new Error(`expected one row, found ${rows.length}: ${text}`);
  return rows[0]!;
};
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** A weekday inside the register's seven days on the run's day. */
export const REGISTER_DAY = "2026-11-06";
const SECTION_4A = "de000000-0000-4000-8000-000000000a41";
const AARAV = "de000000-0000-4000-8000-0000000000d1";
const TEST_2 = "de000000-0000-4000-8000-0000000000e2";

/** A row's id at the dev school, by its name. */
const sessionId = async (h: RewindHelpers, name: string) => (await one<{ id: string }>(h, "select id from public.academic_sessions where school_id = $1 and name = $2", [h.schoolId, name])).id;
const classId = async (h: RewindHelpers, name: string) => (await one<{ id: string }>(h, "select id from public.class_levels where school_id = $1 and name = $2", [h.schoolId, name])).id;
const termId = async (h: RewindHelpers, session: string, name: string) =>
  (await one<{ id: string }>(h, "select t.id from public.session_terms t join public.academic_sessions s on s.id = t.session_id where s.school_id = $1 and s.name = $2 and t.name = $3", [h.schoolId, session, name])).id;
const sectionsOf = async (h: RewindHelpers, className: string) =>
  h.sql<{ id: string; name: string | null; capacity: number | null }>(
    "select sec.id, sec.name, sec.capacity from public.sections sec join public.class_levels cl on cl.id = sec.class_level_id join public.schools s on s.id = sec.school_id and s.current_session_id = sec.session_id where sec.school_id = $1 and cl.name = $2 order by sec.name",
    [h.schoolId, className],
  );
const admin = <T extends { ok: boolean; error?: string }>(h: RewindHelpers, what: string, run: () => Promise<T>) => h.act("admin", run).then((r) => ok(what, r));
const setupSessions = () => import("@/app/actions/setup-sessions");
const setupClasses = () => import("@/app/actions/setup-classes");
/** A session at the dev school, added on School set-up when it is not there. */
async function ensureSession(h: RewindHelpers, name: string, startsOn: string, endsOn: string): Promise<string> {
  const found = await h.sql<{ id: string }>("select id from public.academic_sessions where school_id = $1 and name = $2", [h.schoolId, name]);
  if (found[0]) return found[0].id;
  const { addSession } = await setupSessions();
  await admin(h, `add the ${name} session`, () => addSession(h.slug, { name, startsOn, endsOn }));
  return sessionId(h, name);
}
const setupSubjects = () => import("@/app/actions/setup-subjects");
const setupStaff = () => import("@/app/actions/setup-staff");
const setupKinds = () => import("@/app/actions/setup-kinds");
const setupSettings = () => import("@/app/actions/setup-settings");
const setupCalendar = () => import("@/app/actions/setup-calendar");
const setupTeaching = () => import("@/app/actions/setup-teaching");
const setupResponsibilities = () => import("@/app/actions/setup-responsibilities");
const SESSION = "de000000-0000-4000-8000-000000000a01";
const subjectId = async (h: RewindHelpers, name: string) => (await one<{ id: string }>(h, "select id from public.subjects where school_id = $1 and name = $2", [h.schoolId, name])).id;
const titleId = async (h: RewindHelpers, name: string) => (await one<{ id: string }>(h, "select id from public.staff_designations where school_id = $1 and name = $2", [h.schoolId, name])).id;
const kindId = async (h: RewindHelpers, name: string) => (await one<{ id: string }>(h, "select id from public.staff_kinds where school_id = $1 and name = $2", [h.schoolId, name])).id;
const staffRow = async (h: RewindHelpers, name: string) =>
  one<{ id: string; full_name: string; kind_id: string; designation_id: string | null; joined_on: string | null; left_on: string | null }>(
    h,
    "select id, full_name, kind_id, designation_id, joined_on::text, left_on::text from public.staff where school_id = $1 and full_name = $2",
    [h.schoolId, name],
  );
/** A day counted from today in India, YYYY-MM-DD. */
const dayFromToday = (days: number) => new Date(Date.now() + 5.5 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);

/**
 * The seed has no entry-level admissions, so the first entry-level case plants
 * one, as the school would: the office saves and publishes a Nursery scheme
 * this session on the database functions the Entry-level page calls (two
 * seats filled by points; distance in two bands, and the girl child), and
 * three families send the public form through the function the form's server
 * calls (h.sql, as the local database's owner, in place of the server). Riya
 * lives near; Kabir and Meera farther away, so the points never tie.
 */
let entry: { scheme: string; nursery: string; apps: Record<"Riya" | "Kabir" | "Meera", string> } | null = null;
async function plantEntry(h: RewindHelpers) {
  if (entry) return entry;
  const office = await h.db("office");
  const nursery = await classId(h, "Nursery");
  const save = async (part: string, value: unknown) => {
    const r = await office.rpc("save_entry_scheme", { p_school_id: h.schoolId, p_session_id: SESSION, p_part: part, p_value: value as never });
    if (r.error) throw new Error(`save the scheme's ${part}: ${r.error.message}`);
    return r.data as string;
  };
  const scheme = await save("classes", [{ class_level_id: nursery, seats: 2, general_fill: "points" }]);
  await save("criteria", [
    { kind: "distance", bands: [{ label: "Up to 2 km", points: 70, localities: ["Pitampura"] }, { label: "2 to 5 km", points: 50, localities: ["Rohini"] }] },
    { kind: "girl_child", points: 5 },
  ]);
  await save("steps", [
    { step: "forms_open", starts_on: dayFromToday(-1) },
    { step: "forms_close", starts_on: dayFromToday(10) },
    { step: "first_list", starts_on: dayFromToday(20) },
    { step: "closing", starts_on: dayFromToday(60) },
  ]);
  const seen = (await one<{ seen: string }>(h, "select updated_at::text as seen from public.entry_schemes where id = $1", [scheme])).seen;
  const published = await office.rpc("publish_entry_scheme", { p_scheme_id: scheme, p_seen: seen });
  if (published.error) throw new Error(`publish the scheme: ${published.error.message}`);
  const locality = async (name: string) => (await one<{ id: string }>(h, "select id from public.entry_localities where scheme_id = $1 and name = $2", [scheme, name])).id;
  const [near, far] = [await locality("Pitampura"), await locality("Rohini")];
  const families = [
    { first: "Riya", last: "Kapoor", gender: "girl", locality: near, parent: "Asha Kapoor", phone: "9830000001" },
    { first: "Kabir", last: "Mehra", gender: "boy", locality: far, parent: "Raj Mehra", phone: "9830000002" },
    { first: "Meera", last: "Joshi", gender: "girl", locality: far, parent: "Lata Joshi", phone: "9830000003" },
  ] as const;
  const apps = {} as Record<"Riya" | "Kabir" | "Meera", string>;
  for (const f of families) {
    const form = {
      session_id: SESSION, class_level_id: nursery, first_name: f.first, last_name: f.last, date_of_birth: "2023-01-10", gender: f.gender,
      address: "4 Rose Lane", locality: null, pincode: "110034", first_time_in_school: true, previous_school: null, previous_board: null, previous_class: null,
      previous_result: null, tc_status: null, latest_record: null, apaar_id: null, apaar_declined: false, pen: null, pen_declined: true, aadhaar: null,
      aadhaar_declined: false, class_x_board: null, class_x_roll_no: null, class_x_marks: null, stream: null, transfer_reason: null, declared: true,
      people: [{ relation: "mother", guardian_relation: null, full_name: f.parent, phone: f.phone, email: `${f.first.toLowerCase()}.family@example.test`, is_primary: true, for_sign_in: true }],
      entry: { group: "general", claims: [{ kind: "distance", locality_id: f.locality }] },
    };
    const sent = await one<{ r: { reference: string } }>(h, "select public.submit_admission_application($1, $2::jsonb) as r", [h.slug, JSON.stringify(form)]);
    apps[f.first] = (await one<{ id: string }>(h, "select id from public.admission_applications where reference = $1", [sent.r.reference])).id;
  }
  entry = { scheme, nursery, apps };
  return entry;
}
/** A claim of the planted scheme: its id and how it stands. */
const claimOf = (h: RewindHelpers, applicationId: string, kind: string) =>
  one<{ id: string; status: string }>(h, "select id, status from public.admission_application_claims where application_id = $1 and kind = $2", [applicationId, kind]);
const entryClaims = () => import("@/app/actions/entry-claims");

/** Sunita's post title before edit_staff_member, kept for its tidy. */
let sunitaTitle: string | null = null;
/** The Classes' order before move_class, kept for its tidy. */
let classOrder: string[] = [];

export const REWIND_CASES: readonly RewindCase[] = [
  {
    kind: "add_to_diary",
    who: "teacher",
    words: "Note in my diary that Aarav's mother will send the trip form",
    call: { tool: "add_to_diary", input: { words: "Aarav's mother will send the trip form", dueOn: null, child: "Aarav" } },
    colleague: {
      who: "teacher",
      does: "the teacher corrects the entry on My memory",
      async change(h, after) {
        const { saveMemoryEntry } = await import("@/app/actions/memory");
        ok("correct the entry", await h.act("teacher", () => saveMemoryEntry(h.slug, { key: randomUUID(), entryId: str(after.entryId), kind: "note", body: "Aarav's mother sent the trip form", aboutOn: null, dueOn: null, studentId: AARAV, sectionId: null, applicationId: null, staffId: null, sourcePlace: null })));
      },
    },
  },
  {
    kind: "add_note_to_diary",
    who: "parent",
    words: "Remember that I pick Aarav up at 2 on Fridays",
    call: { tool: "add_note_to_diary", input: { words: "I pick Aarav up at 2 on Fridays", kind: "preference", child: "Aarav" } },
    colleague: {
      who: "parent",
      does: "the parent removes the note on My memory",
      async change(h, after) {
        const { forgetEntry } = await import("@/lib/memory/operations");
        const db = await h.db("parent");
        const gone = await forgetEntry(db as never, str(after.entryId));
        if (!gone.ok) throw new Error(`forget the note: ${gone.refusal}`);
      },
    },
  },
  {
    kind: "mark_register",
    who: "teacher",
    words: "Mark Aarav and Diya absent on 6 November",
    call: { tool: "mark_register", input: { section: "4-A", day: REGISTER_DAY, children: [{ child: "Aarav", status: "absent" }, { child: "Diya", status: "absent" }] } },
    leaves: { columns: { attendance: ["marked_at", "marked_by"] }, why: "each child's attendance is back as it was; who marked it and when now show the Undo, and the register's history keeps every earlier mark" },
    colleague: {
      who: "teacher2",
      does: "another teacher marks Aarav present on the register",
      async change(h) {
        const { markAttendance } = await import("@/app/actions/attendance");
        ok("mark Aarav present", await h.act("teacher2", () => markAttendance(h.slug, { sectionId: SECTION_4A, studentId: AARAV, day: REGISTER_DAY, status: "present" })));
      },
    },
    async tidy(h) {
      const { takeBackAttendanceMark } = await import("@/app/actions/attendance");
      for (const m of await h.sql<{ id: string }>("select id from public.attendance where section_id = $1 and day = $2", [SECTION_4A, REGISTER_DAY])) {
        await h.act("teacher", () => takeBackAttendanceMark(h.slug, { markId: m.id }));
      }
    },
  },
  {
    kind: "save_marks",
    who: "teacher",
    words: "Save Aarav's mark of 31 and Kabir's of 44 in Sample test 2",
    call: { tool: "save_marks", input: { testId: TEST_2, marks: [{ child: "Aarav", mark: "31" }, { child: "Kabir", mark: "44" }] } },
    leaves: { columns: { marks: ["mark_changed_at"] }, why: "each mark is back as it was; when it last changed now shows the Undo" },
    colleague: {
      who: "teacher",
      does: "the teacher changes Aarav's mark on the mark sheet",
      async change(h) {
        const { saveMark } = await import("@/app/actions/marks");
        ok("change Aarav's mark", await h.act("teacher", () => saveMark(h.slug, { testId: TEST_2, studentId: AARAV, mark: "33" })));
      },
    },
  },
  {
    kind: "send_notice",
    who: "teacher",
    words: "Send 4-A's parents a notice that the trip is on Monday",
    call: { tool: "draft_notice", input: { audience: "section", to: ["4-A"], title: "Trip on Monday", body: "The Class IV trip to the science museum is on Monday. Please send a packed lunch.", deadline: null, urgent: false } },
    cannotUndo: true,
  },
  {
    kind: "move_application",
    who: "office",
    words: "Take Vihaan Mehta's application off the waiting list and back under review",
    call: { tool: "move_application", input: { application: "ADM-5EED-0002", to: "under_review", note: null } },
    leaves: { rowsAdded: { admission_application_steps: true }, why: "the application is back on the waiting list; its history on its page lists the move and the move back" },
    colleague: {
      who: "office",
      does: "the office marks the application withdrawn on its page",
      async change(h, after) {
        const { decideApplication } = await import("@/app/actions/admission-decisions");
        ok("withdraw the application", await h.act("office", () => decideApplication(h.slug, str(after.applicationId), "under_review", "withdrawn", "")));
      },
    },
    async tidy(h) {
      const { decideApplication } = await import("@/app/actions/admission-decisions");
      const app = await one<{ id: string }>(h, "select id from public.admission_applications where reference = 'ADM-5EED-0002'");
      ok("put the application under review", await h.act("office", () => decideApplication(h.slug, app.id, "withdrawn", "under_review", "")));
      ok("put the application back on the waiting list", await h.act("office", () => decideApplication(h.slug, app.id, "under_review", "waiting_list", "")));
    },
  },
  {
    kind: "record_test_result",
    who: "office",
    words: "Ishaan Rao passed the entrance test with 72%",
    call: { tool: "record_test_result", input: { application: "ADM-0E01-0001", result: "Passed, 72%" } },
    leaves: { rowsAdded: { admission_application_steps: true }, why: "the application's test result is back as it was; its history on its page lists the result and its removal" },
    async prepare(h) {
      const { plantApplication } = await import("./planted");
      const queries = plantApplication(
        {
          id: "de000000-0000-4000-8000-00000000ee01",
          reference: "ADM-0E01-0001",
          className: "Class IX",
          firstName: "Ishaan",
          lastName: "Rao",
          dateOfBirth: "2012-05-14",
          gender: "boy",
          address: "14 Lake Road",
          locality: "Sector 9",
          pincode: "110001",
          previousSchool: "Green Park School",
          previousClass: "Class VIII",
          previousResult: "A1",
          people: [{ relation: "father", fullName: "Manish Rao", phone: "9810000099", email: "manish.rao@example.test", primary: true, signIn: true }],
        } satisfies PlantedApplication,
        h.schoolId,
      );
      for (const q of queries) await h.sql(q.text, q.values);
    },
    colleague: {
      who: "office",
      does: "the office corrects the test result on the application's page",
      async change(h, after) {
        const { saveTestResult } = await import("@/app/actions/admission-decisions");
        ok("correct the test result", await h.act("office", () => saveTestResult(h.slug, str(after.applicationId), "Passed, 74%")));
      },
    },
  },
  {
    kind: "give_parent_sign_in",
    who: "office",
    words: "Pooja, Aarav's mother, signs in with pooja.test@example.test now",
    call: { tool: "give_parent_sign_in", input: { child: "Aarav", parent: "Pooja Parent Test", email: "pooja.test@example.test" } },
    cannotUndo: true,
  },
  {
    kind: "accept_application",
    who: "office",
    words: "Accept Anaya Kapoor into 8-A",
    call: { tool: "accept_application", input: { application: "ADM-5EED-0001", section: "8-A", notPlacedYet: false, admissionNo: "DEV-101", admittedOn: null, notTheSameChild: false } },
    // Undo ends the admission as entered in error (#575): the application is
    // back where it stood, and what the mistake made stays as its trace.
    leaves: {
      columns: { admission_applications: ["updated_at"], admission_application_people: ["guardian_id"] },
      rowsAdded: {
        students: (row) => row.archived_at !== null && row.admission_no === null,
        student_admissions: (row) => row.entered_in_error_at !== null && row.leaving_reason === "Entered in error",
        enrollments: (row) => row.status === "entered_in_error",
        guardians: true,
        student_guardians: true,
        admission_application_steps: true,
      },
      why: "the application is back where it stood and no register or roster holds the child; the admission stays as entered in error, with the hidden record that gave its number back, the family's records, and the application's history of the accept and the take-back",
    },
    colleague: {
      who: "office",
      does: "the office records the child as leaving on the child's record",
      async change(h, after) {
        const { recordLeaving } = await import("@/app/actions/leaving");
        const { todayInIndia } = await import("@/lib/attendance/register");
        ok("record the child as leaving", await h.act("office", () => recordLeaving(h.slug, { studentId: str(after.studentId), lastDay: todayInIndia(), reason: "Family moved away" })));
      },
    },
  },
  {
    kind: "keep_as_skill",
    who: "teacher",
    words: "Keep this as a skill: list who has no mark yet, then tell me",
    call: { tool: "keep_as_skill", input: { name: "Missing marks", steps: ["List the children with no mark yet in my latest test", "Tell me their names"], forWholeSchool: false, offer: null } },
    again: { tool: "keep_as_skill", input: { name: "Missing marks again", steps: ["List the children with no mark yet in my latest test", "Tell me their names"], forWholeSchool: false, offer: null } },
    colleague: {
      who: "teacher",
      does: "the teacher changes the skill's steps on My skills",
      async change(h, after) {
        const db = await h.db("teacher");
        const r = await db.rpc("rahat_skill_new_version", { p_skill: str(after.skillId), p_steps: ["List the children with no mark yet", "Tell me their names and roll numbers"] } as never);
        if (r.error) throw new Error(`change the skill: ${r.error.message}`);
      },
    },
  },
  {
    kind: "change_skill",
    who: "teacher",
    words: "Change my Friday absences skill to also list late comers",
    call: { tool: "change_skill", input: { skill: "Friday absences", whose: "mine", steps: ["List who was absent this week", "List who came late", "Tell me"] } },
    leaves: { rowsAdded: { rahat_skill_versions: true }, why: "the skill is back on the version it was on; the version Rahat wrote stays in its history, as every version does" },
    colleague: {
      who: "teacher",
      does: "the teacher saves new steps for the skill on My skills",
      async change(h, after) {
        const db = await h.db("teacher");
        const r = await db.rpc("rahat_skill_new_version", { p_skill: str(after.skillId), p_steps: ["List who was absent this week", "Tell me"] } as never);
        if (r.error) throw new Error(`change the skill: ${r.error.message}`);
      },
    },
  },
  {
    kind: "use_skill_version",
    who: "teacher",
    words: "Go back to version 1 of Friday absences",
    call: { tool: "use_skill_version", input: { skill: "Friday absences", whose: "mine", version: 1 } },
    colleague: {
      who: "teacher",
      does: "the teacher saves new steps for the skill on My skills",
      async change(h, after) {
        const db = await h.db("teacher");
        const r = await db.rpc("rahat_skill_new_version", { p_skill: str(after.skillId), p_steps: ["List who was absent today", "Tell me"] } as never);
        if (r.error) throw new Error(`change the skill: ${r.error.message}`);
      },
    },
  },
  {
    kind: "stop_skill",
    who: "teacher",
    words: "Stop my Friday absences skill",
    call: { tool: "stop_skill", input: { skill: "Friday absences", whose: "mine" } },
    cannotUndo: true,
  },
  {
    kind: "answer_school_skill",
    who: "admin",
    words: "Approve the PTM slips skill for the whole school",
    call: { tool: "answer_school_skill", input: { skill: "PTM slips", approve: true } },
    cannotUndo: true,
  },
  {
    kind: "schedule_task",
    who: "teacher",
    words: "Every Monday at 7:30 am, tell me who has no mark yet",
    call: { tool: "schedule_task", input: { title: "Missing marks on Monday", words: "Tell me who has no mark yet in my latest test", days: ["monday"], onDate: null, at: "7:30 am", skill: null } },
    again: { tool: "schedule_task", input: { title: "Missing marks on Tuesday", words: "Tell me who has no mark yet in my latest test", days: ["tuesday"], onDate: null, at: "7:30 am", skill: null } },
    colleague: {
      who: "teacher",
      does: "the teacher stops the task on Scheduled tasks",
      async change(h, after) {
        const db = await h.db("teacher");
        const r = await db.rpc("rahat_stop_task", { p_task: str(after.taskId) });
        if (r.error) throw new Error(`stop the task: ${r.error.message}`);
      },
    },
  },
  {
    kind: "stop_scheduled_task",
    who: "teacher",
    words: "Stop my Monday absences task",
    call: { tool: "stop_scheduled_task", input: { title: "Monday absences" } },
    cannotUndo: true,
  },
  {
    kind: "set_reminder",
    who: "teacher",
    words: "Remind me on Monday at 9 am to collect the trip forms",
    call: { tool: "set_reminder", input: { words: "Collect the trip forms", on: "2026-11-09", at: "9:00 am", repeats: null, child: null } },
    colleague: {
      who: "teacher",
      does: "the teacher stops the reminder on the Reminders list",
      async change(h, after) {
        const db = await h.db("teacher");
        const r = await db.rpc("rahat_stop_reminder", { p_id: str(after.reminderId) });
        if (r.error) throw new Error(`stop the reminder: ${r.error.message}`);
      },
    },
  },

  // My calendar (./changes/meetings.ts): everyone a meeting invites sees it at once, and is told when
  // it is cancelled, so neither card can be undone. The days are counted from the run's day.
  {
    kind: "add_to_calendar",
    who: "teacher",
    words: "Set up a maths help class for 4-A's parents a week from today at 4 pm in Room 12, and invite Sunita",
    call: {
      tool: "add_to_calendar",
      input: { title: "Maths help class", on: dayFromToday(7), at: "4 pm", minutes: null, weekly: null, until: null, link: null, place: "Room 12", note: null, invite: [{ who: "section", names: ["4-A"] }, { who: "colleague", names: ["Sunita"] }] },
    },
    cannotUndo: true,
  },
  {
    kind: "cancel_meeting",
    who: "teacher",
    words: "Cancel the Science club the week after next",
    call: { tool: "cancel_meeting", input: { meeting: "Science club", on: dayFromToday(14) } },
    cannotUndo: true,
    // A weekly club the teacher sets up on My calendar's own form, for all staff, on the weekday a week from today.
    async prepare(h) {
      const { addMeeting } = await import("@/app/actions/meetings");
      const first = dayFromToday(7);
      const weekday = new Date(`${first}T00:00:00Z`).getUTCDay() || 7;
      const input = { title: "Science club", startsOn: first, startsAt: "3 pm", minutes: "45", often: "weekly" as const, weekdays: [weekday], untilOn: dayFromToday(35), link: "", place: "Lab", note: "", invites: [{ audience: "staff", targets: [] }] };
      await h.act("teacher", () => addMeeting(h.slug, randomUUID(), input)).then((r) => ok("set up the Science club", r));
    },
  },

  // School set-up, part 1: sessions, terms, Classes and Sections (./changes/setup.ts), as the admin.
  {
    kind: "add_session",
    who: "admin",
    words: "Add the 2027-28 session, 1 April 2027 to 31 March 2028",
    call: { tool: "change_session", input: { do: "add", session: null, name: "2027-28", startsOn: "2027-04-01", endsOn: "2028-03-31" } },
    colleague: [
      {
        who: "admin",
        does: "the admin adds a term to the new session on School set-up",
        async change(h, after) {
          const { addTerm } = await setupSessions();
          await admin(h, "add a term", () => addTerm(h.slug, str(after.sessionId), { name: "Term I", startsOn: "2027-04-01", endsOn: "2027-09-30" }));
        },
      },
      {
        who: "admin",
        does: "the admin renames the new session on School set-up",
        again: { tool: "change_session", input: { do: "add", session: null, name: "2028-29", startsOn: "2028-04-01", endsOn: "2029-03-31" } },
        async change(h, after) {
          const { updateSession } = await setupSessions();
          await admin(h, "rename the session", () => updateSession(h.slug, str(after.sessionId), { name: "Session 2028-29", startsOn: "2028-04-01", endsOn: "2029-03-31" }));
        },
      },
    ],
    // Undo leaves the session a colleague put a term on or renamed (#640), so the cases after start without them.
    async tidy(h) {
      const { removeSession } = await setupSessions();
      for (const s of await h.sql<{ id: string }>("select id from public.academic_sessions where school_id = $1 and name in ('2027-28', '2028-29', 'Session 2028-29')", [h.schoolId])) {
        await admin(h, "remove the session", () => removeSession(h.slug, s.id));
      }
    },
  },
  {
    kind: "edit_session",
    who: "admin",
    words: "Rename the 2026-27 session to 2026-2027",
    call: { tool: "change_session", input: { do: "edit", session: "2026-27", name: "2026-2027", startsOn: null, endsOn: null } },
    colleague: {
      who: "admin",
      does: "the admin renames the session again on School set-up",
      async change(h, after) {
        const { updateSession } = await setupSessions();
        await admin(h, "rename the session", () => updateSession(h.slug, str(after.sessionId), { name: "Session 2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" }));
      },
    },
    async tidy(h) {
      const { updateSession } = await setupSessions();
      await admin(h, "put the session's name back", () => updateSession(h.slug, "de000000-0000-4000-8000-000000000a01", { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" }));
    },
  },
  {
    kind: "make_session_current",
    who: "admin",
    words: "Make 2027-28 the current session",
    call: { tool: "change_session", input: { do: "make_current", session: "2027-28", name: null, startsOn: null, endsOn: null } },
    async prepare(h) {
      await ensureSession(h, "2027-28", "2027-04-01", "2028-03-31");
      await ensureSession(h, "2028-29", "2028-04-01", "2029-03-31");
    },
    colleague: {
      who: "admin",
      does: "the admin makes another session current on School set-up",
      async change(h) {
        const { makeSessionCurrent } = await setupSessions();
        await admin(h, "make 2028-29 current", async () => makeSessionCurrent(h.slug, await sessionId(h, "2028-29")));
      },
    },
    async tidy(h) {
      const { makeSessionCurrent } = await setupSessions();
      await admin(h, "make 2026-27 current again", () => makeSessionCurrent(h.slug, "de000000-0000-4000-8000-000000000a01"));
    },
  },
  {
    kind: "remove_session",
    who: "admin",
    words: "Remove the 2028-29 session",
    call: { tool: "change_session", input: { do: "remove", session: "2028-29", name: null, startsOn: null, endsOn: null } },
    cannotUndo: true,
  },
  {
    kind: "add_term",
    who: "admin",
    words: "Add a Term II to 2027-28, October to March",
    call: { tool: "change_term", input: { do: "add", session: "2027-28", term: null, name: "Term II", startsOn: "2027-10-01", endsOn: "2028-03-31" } },
    async prepare(h) {
      await ensureSession(h, "2027-28", "2027-04-01", "2028-03-31");
    },
    colleague: {
      who: "admin",
      does: "the admin renames the new term on School set-up",
      async change(h, after) {
        const { updateTerm } = await setupSessions();
        await admin(h, "rename the term", () => updateTerm(h.slug, str(after.termId), { name: "Second term", startsOn: "2027-10-01", endsOn: "2028-03-31" }));
      },
    },
    async tidy(h) {
      const { removeTerm } = await setupSessions();
      for (const t of await h.sql<{ id: string }>("select t.id from public.session_terms t join public.academic_sessions s on s.id = t.session_id where s.school_id = $1 and s.name = '2027-28' and t.name <> 'Term I'", [h.schoolId])) {
        await admin(h, "remove the term", () => removeTerm(h.slug, t.id));
      }
    },
  },
  {
    kind: "edit_term",
    who: "admin",
    words: "Rename Term II of 2026-27 to Second term",
    call: { tool: "change_term", input: { do: "edit", session: "2026-27", term: "Term II", name: "Second term", startsOn: null, endsOn: null } },
    colleague: {
      who: "admin",
      does: "the admin renames the term again on School set-up",
      async change(h, after) {
        const { updateTerm } = await setupSessions();
        await admin(h, "rename the term", () => updateTerm(h.slug, str(after.termId), { name: "Term 2", startsOn: "2026-10-01", endsOn: "2027-03-31" }));
      },
    },
    async tidy(h) {
      const { updateTerm } = await setupSessions();
      await admin(h, "put the term's name back", async () => updateTerm(h.slug, await termId(h, "2026-27", "Term 2"), { name: "Term II", startsOn: "2026-10-01", endsOn: "2027-03-31" }));
    },
  },
  {
    kind: "remove_term",
    who: "admin",
    words: "Remove Term I from 2027-28",
    call: { tool: "change_term", input: { do: "remove", session: "2027-28", term: "Term I", name: null, startsOn: null, endsOn: null } },
    async prepare(h) {
      const { addTerm } = await setupSessions();
      const id = await ensureSession(h, "2027-28", "2027-04-01", "2028-03-31");
      await admin(h, "add Term I to 2027-28", () => addTerm(h.slug, id, { name: "Term I", startsOn: "2027-04-01", endsOn: "2027-09-30" }));
    },
    cannotUndo: true,
  },
  {
    kind: "add_class",
    who: "admin",
    words: "Add a Bridge Course class at the end",
    call: { tool: "change_class", input: { do: "add", className: null, name: "Bridge Course", shortName: "BC", yearOfSchool: "none", after: "end" } },
    colleague: [
      {
        who: "admin",
        does: "the admin adds a Section to the new Class on School set-up",
        async change(h, after) {
          const { addSection } = await setupClasses();
          await admin(h, "add a Section", () => addSection(h.slug, "de000000-0000-4000-8000-000000000a01", str(after.classId), { name: "A", capacity: 30 }));
        },
      },
      {
        who: "admin",
        does: "the admin renames the new Class on School set-up",
        again: { tool: "change_class", input: { do: "add", className: null, name: "Foundation Course", shortName: "FC", yearOfSchool: "none", after: "end" } },
        async change(h, after) {
          const { updateClass } = await setupClasses();
          await admin(h, "rename the Class", () => updateClass(h.slug, str(after.classId), { name: "Foundation Year", shortName: "FY", level: null }));
        },
      },
    ],
    async tidy(h) {
      const { removeClass, removeSection } = await setupClasses();
      for (const name of ["Bridge Course", "Foundation Year", "Foundation Course"]) {
        const found = await h.sql<{ id: string }>("select id from public.class_levels where school_id = $1 and name = $2", [h.schoolId, name]);
        if (found.length === 0) continue;
        for (const sec of await sectionsOf(h, name)) await admin(h, "remove the Section", () => removeSection(h.slug, sec.id));
        await admin(h, "remove the Class", () => removeClass(h.slug, found[0]!.id));
      }
    },
  },
  {
    kind: "edit_class",
    who: "admin",
    words: "Rename Class V to Class 5",
    call: { tool: "change_class", input: { do: "edit", className: "Class V", name: "Class 5", shortName: null, yearOfSchool: null, after: null } },
    colleague: {
      who: "admin",
      does: "the admin renames the Class again on School set-up",
      async change(h, after) {
        const { updateClass } = await setupClasses();
        await admin(h, "rename the Class", () => updateClass(h.slug, str(after.classId), { name: "Class Five", shortName: "5", level: 5 }));
      },
    },
    async tidy(h) {
      const { updateClass } = await setupClasses();
      await admin(h, "put the Class's name back", async () => updateClass(h.slug, await classId(h, "Class Five"), { name: "Class V", shortName: "5", level: 5 }));
    },
  },
  {
    kind: "move_class",
    who: "admin",
    words: "Move Class XII to the start of the list",
    call: { tool: "change_class", input: { do: "move", className: "Class XII", name: null, shortName: null, yearOfSchool: null, after: "start" } },
    async prepare(h) {
      classOrder = (await h.sql<{ id: string }>("select id from public.class_levels where school_id = $1 order by sort_order, name", [h.schoolId])).map((r) => r.id);
    },
    colleague: {
      who: "admin",
      does: "the admin moves another Class on School set-up",
      async change(h) {
        const { saveClassOrder } = await setupClasses();
        const now = (await h.sql<{ id: string }>("select id from public.class_levels where school_id = $1 order by sort_order, name", [h.schoolId])).map((r) => r.id);
        await admin(h, "move a Class", () => saveClassOrder(h.slug, [now[now.length - 1]!, ...now.slice(0, -1)]));
      },
    },
    async tidy(h) {
      const { saveClassOrder } = await setupClasses();
      await admin(h, "put the Classes' order back", () => saveClassOrder(h.slug, classOrder));
    },
  },
  {
    kind: "remove_class",
    who: "admin",
    words: "Remove the Old Course class",
    call: { tool: "change_class", input: { do: "remove", className: "Old Course", name: null, shortName: null, yearOfSchool: null, after: null } },
    async prepare(h) {
      const { addClass } = await setupClasses();
      await admin(h, "add the Old Course class", () => addClass(h.slug, { name: "Old Course", shortName: "OC", level: null, after: "end" }));
    },
    cannotUndo: true,
  },
  {
    kind: "add_section",
    who: "admin",
    words: "Add Section A to Class VI with 40 seats",
    call: { tool: "change_section", input: { do: "add", session: null, className: "Class VI", section: null, name: "A", noName: false, seats: 40, firstSectionName: null } },
    again: { tool: "change_section", input: { do: "add", session: null, className: "Class VII", section: null, name: "A", noName: false, seats: 40, firstSectionName: null } },
    colleague: {
      who: "admin",
      does: "the admin changes the new Section's seats on School set-up",
      async change(h, after) {
        const { updateSection } = await setupClasses();
        await admin(h, "change the seats", () => updateSection(h.slug, str(after.sectionId), { name: "A", capacity: 35 }));
      },
    },
    async tidy(h) {
      const { removeSection } = await setupClasses();
      for (const sec of await sectionsOf(h, "Class VII")) await admin(h, "remove the Section", () => removeSection(h.slug, sec.id));
    },
  },
  {
    kind: "edit_section",
    who: "admin",
    words: "Give 8-A 35 seats",
    call: { tool: "change_section", input: { do: "edit", session: null, className: null, section: "8-A", name: null, noName: false, seats: 35, firstSectionName: null } },
    colleague: {
      who: "admin",
      does: "the admin changes 8-A's seats again on School set-up",
      async change(h, after) {
        const { updateSection } = await setupClasses();
        await admin(h, "change the seats", () => updateSection(h.slug, str(after.sectionId), { name: "A", capacity: 30 }));
      },
    },
  },
  {
    kind: "remove_section",
    who: "admin",
    words: "Remove Section 5-B",
    call: { tool: "change_section", input: { do: "remove", session: null, className: null, section: "5-B", name: null, noName: false, seats: null, firstSectionName: null } },
    async prepare(h) {
      const { addSection } = await setupClasses();
      await admin(h, "add Section 5-B", async () => addSection(h.slug, "de000000-0000-4000-8000-000000000a01", await classId(h, "Class V"), { name: "B", capacity: 30 }));
    },
    cannotUndo: true,
  },

  // School set-up, part 1's second half: the usual Classes, Sections in bulk, subjects and how each Class is taught them (./changes/setup-lists.ts).
  {
    kind: "add_usual_classes",
    who: "admin",
    words: "Add Playgroup to the usual Classes",
    call: { tool: "add_in_bulk", input: { what: "usual_classes", session: null, classNames: null, sectionNames: null, word: null, numbers: "roman_names_number_labels", from: "Class XII", to: "Class XII" } },
    again: { tool: "add_in_bulk", input: { what: "usual_classes", session: null, classNames: null, sectionNames: null, word: null, numbers: "roman_names_number_labels", from: "Class XI", to: "Class XI" } },
    // The seed has the whole usual list, so two of its empty Classes go first.
    async prepare(h) {
      const { removeClass } = await setupClasses();
      for (const name of ["Class XI", "Class XII"]) await admin(h, `remove ${name}`, async () => removeClass(h.slug, await classId(h, name)));
    },
    colleague: {
      who: "admin",
      does: "the admin renames the new Class on School set-up",
      async change(h) {
        const { updateClass } = await setupClasses();
        await admin(h, "rename the Class", async () => updateClass(h.slug, await classId(h, "Class XI"), { name: "Class 11", shortName: "11", level: 11 }));
      },
    },
    async tidy(h) {
      const { addUsualClasses, updateClass } = await setupClasses();
      await admin(h, "put Class XI's name back", async () => updateClass(h.slug, await classId(h, "Class 11"), { name: "Class XI", shortName: "11", level: 11 }));
      await admin(h, "add Class XII back", () => addUsualClasses(h.slug, { word: "Class", style: "roman_names_number_labels", fromIndex: 14, toIndex: 14 }));
    },
  },
  {
    kind: "add_sections_to_classes",
    who: "admin",
    words: "Add Sections A and B to Class IX and Class X",
    call: { tool: "add_in_bulk", input: { what: "sections", session: null, classNames: ["Class IX", "Class X"], sectionNames: ["A", "B"], word: null, numbers: null, from: null, to: null } },
    again: { tool: "add_in_bulk", input: { what: "sections", session: null, classNames: ["Class XI"], sectionNames: ["A"], word: null, numbers: null, from: null, to: null } },
    colleague: {
      who: "admin",
      does: "the admin changes a new Section's seats on School set-up",
      async change(h) {
        const { updateSection } = await setupClasses();
        const sec = (await sectionsOf(h, "Class XI"))[0]!;
        await admin(h, "change the seats", () => updateSection(h.slug, sec.id, { name: sec.name, capacity: 25 }));
      },
    },
    async tidy(h) {
      const { removeSection } = await setupClasses();
      for (const sec of await sectionsOf(h, "Class XI")) await admin(h, "remove the Section", () => removeSection(h.slug, sec.id));
    },
  },
  {
    kind: "add_subjects",
    who: "admin",
    words: "Add Sanskrit as a subject",
    call: { tool: "change_subject", input: { do: "add", subject: null, names: ["Sanskrit"], name: null, shortName: null } },
    again: { tool: "change_subject", input: { do: "add", subject: null, names: ["French"], name: null, shortName: null } },
    colleague: {
      who: "admin",
      does: "the admin renames the new subject on School set-up",
      async change(h) {
        const { updateSubject } = await setupSubjects();
        await admin(h, "rename the subject", async () => updateSubject(h.slug, await subjectId(h, "French"), { name: "French (optional)", shortName: null }));
      },
    },
    // Undo leaves the subject the colleague renamed (#640).
    async tidy(h) {
      const { removeSubject } = await setupSubjects();
      for (const name of ["French", "French (optional)"]) {
        const found = await h.sql<{ id: string }>("select id from public.subjects where school_id = $1 and name = $2", [h.schoolId, name]);
        for (const x of found) await admin(h, "remove the subject", () => removeSubject(h.slug, x.id));
      }
    },
  },
  {
    kind: "edit_subject",
    who: "admin",
    words: "Rename EVS to Environmental Studies",
    call: { tool: "change_subject", input: { do: "edit", subject: "EVS", names: null, name: "Environmental Studies", shortName: null } },
    colleague: {
      who: "admin",
      does: "the admin renames the subject again on School set-up",
      async change(h, after) {
        const { updateSubject } = await setupSubjects();
        await admin(h, "rename the subject", () => updateSubject(h.slug, str(after.subjectId), { name: "Env. Studies", shortName: null }));
      },
    },
    async tidy(h) {
      const { updateSubject } = await setupSubjects();
      await admin(h, "put the subject's name back", async () => updateSubject(h.slug, await subjectId(h, "Env. Studies"), { name: "EVS", shortName: null }));
    },
  },
  {
    kind: "remove_subject",
    who: "admin",
    words: "Remove the subject Old Subject",
    call: { tool: "change_subject", input: { do: "remove", subject: "Old Subject", names: null, name: null, shortName: null } },
    async prepare(h) {
      const { addSubjects } = await setupSubjects();
      await admin(h, "add Old Subject", () => addSubjects(h.slug, "Old Subject"));
    },
    cannotUndo: true,
  },
  {
    kind: "stop_subject",
    who: "admin",
    words: "Stop offering Urdu",
    call: { tool: "change_subject", input: { do: "stop", subject: "Urdu", names: null, name: null, shortName: null } },
    // Every seeded subject is taught this session, and the page stops only one that is not.
    async prepare(h) {
      const { addSubjects } = await setupSubjects();
      await admin(h, "add Urdu", () => addSubjects(h.slug, "Urdu"));
    },
    colleague: {
      who: "admin",
      does: "the admin offers the subject again on School set-up",
      async change(h, after) {
        const { restoreSubject } = await setupSubjects();
        await admin(h, "offer the subject again", () => restoreSubject(h.slug, str(after.subjectId)));
      },
    },
  },
  {
    kind: "restore_subject",
    who: "admin",
    words: "Offer Painting again",
    call: { tool: "change_subject", input: { do: "restore", subject: "Painting", names: null, name: null, shortName: null } },
    async prepare(h) {
      const { addSubjects, archiveSubject } = await setupSubjects();
      await admin(h, "add Painting", () => addSubjects(h.slug, "Painting"));
      await admin(h, "stop offering Painting", async () => archiveSubject(h.slug, await subjectId(h, "Painting")));
    },
    leaves: { columns: { subjects: ["archived_at"] }, why: "stopped again, it carries the time Undo stopped it, which no page shows" },
    colleague: {
      who: "admin",
      does: "the admin stops offering the subject again on School set-up",
      async change(h, after) {
        const { archiveSubject } = await setupSubjects();
        await admin(h, "stop offering the subject", () => archiveSubject(h.slug, str(after.subjectId)));
      },
    },
  },
  {
    kind: "set_class_subjects",
    who: "admin",
    words: "Class VI is taught English and Mathematics",
    call: { tool: "class_subjects", input: { do: "set", session: null, className: "Class VI", subjects: [{ subject: "English", taught: "whole_section", choice: null }, { subject: "Mathematics", taught: "whole_section", choice: null }], toClasses: null } },
    colleague: {
      who: "admin",
      does: "the admin takes Mathematics away from Class VI on School set-up",
      async change(h) {
        const { saveClassSubjects } = await setupSubjects();
        await admin(h, "change Class VI's subjects", async () => saveClassSubjects(h.slug, SESSION, await classId(h, "Class VI"), [{ subjectId: await subjectId(h, "Mathematics"), taughtTo: null }]));
      },
    },
    async tidy(h) {
      const { saveClassSubjects } = await setupSubjects();
      await admin(h, "take English away from Class VI", async () => saveClassSubjects(h.slug, SESSION, await classId(h, "Class VI"), [{ subjectId: await subjectId(h, "English"), taughtTo: null }]));
    },
  },
  {
    kind: "copy_class_subjects",
    who: "admin",
    words: "Teach Class VII the same subjects as Class IV",
    call: { tool: "class_subjects", input: { do: "copy", session: null, className: "Class IV", subjects: null, toClasses: ["Class VII"] } },
  },

  // School set-up: the staff and their post titles (./changes/setup-staff.ts).
  {
    kind: "add_staff_member",
    who: "admin",
    words: "Add Neha Sharma as a teacher, PRT, neha.sharma@dev-school.test",
    call: { tool: "change_staff", input: { do: "add", person: null, name: "Neha Sharma", email: "neha.sharma@dev-school.test", kind: "Teacher", postTitle: "PRT", joinedOn: null, leftOn: null } },
    cannotUndo: true,
  },
  {
    kind: "edit_staff_member",
    who: "admin",
    words: "Sunita Teacher Test is a PGT now",
    call: { tool: "change_staff", input: { do: "edit", person: "Sunita Teacher Test", name: null, email: null, kind: null, postTitle: "PGT", joinedOn: null, leftOn: null } },
    async prepare(h) {
      sunitaTitle = (await staffRow(h, "Sunita Teacher Test")).designation_id;
    },
    colleague: {
      who: "admin",
      does: "the admin changes her post title again on School set-up",
      async change(h) {
        const { updateStaffMember } = await setupStaff();
        const row = await staffRow(h, "Sunita Teacher Test");
        await admin(h, "change the post title", async () => updateStaffMember(h.slug, row.id, { name: row.full_name, kindId: row.kind_id, designationId: await titleId(h, "PRT"), joinedOn: row.joined_on, leftOn: row.left_on }));
      },
    },
    async tidy(h) {
      const { updateStaffMember } = await setupStaff();
      const row = await staffRow(h, "Sunita Teacher Test");
      await admin(h, "put her post title back", () => updateStaffMember(h.slug, row.id, { name: row.full_name, kindId: row.kind_id, designationId: sunitaTitle, joinedOn: row.joined_on, leftOn: row.left_on }));
    },
  },
  {
    kind: "sign_out_everywhere",
    who: "admin",
    words: "Sign Sunita Teacher Test out everywhere",
    call: { tool: "change_staff", input: { do: "sign_out", person: "Sunita Teacher Test", name: null, email: null, kind: null, postTitle: null, joinedOn: null, leftOn: null } },
    cannotUndo: true,
    // Her sign-ins (the run's own, as the second teacher) are kept by Supabase Auth, not in the school's tables.
    outside: { table: "auth.sessions (Sunita)", query: "select s.id::text as id, s.user_id from auth.sessions s join auth.users u on u.id = s.user_id where u.email = 'teacher2@dev-school.test'" },
    async tidy(h) {
      h.forget("teacher2");
    },
  },
  {
    kind: "remove_staff_member",
    who: "admin",
    words: "Remove Old Staff Member from the staff list",
    call: { tool: "change_staff", input: { do: "remove", person: "Old Staff Member", name: null, email: null, kind: null, postTitle: null, joinedOn: null, leftOn: null } },
    async prepare(h) {
      const { addStaffMember } = await setupStaff();
      await admin(h, "add Old Staff Member", async () => addStaffMember(h.slug, { name: "Old Staff Member", email: "", kindId: await kindId(h, "Support, no access"), designationId: null, joinedOn: null }));
    },
    cannotUndo: true,
  },
  {
    kind: "add_post_title",
    who: "admin",
    words: "Add Sports Coach as a post title",
    call: { tool: "change_post_title", input: { do: "add", title: null, name: "Sports Coach" } },
    again: { tool: "change_post_title", input: { do: "add", title: null, name: "Dance Teacher" } },
    colleague: {
      who: "admin",
      does: "the admin renames the new post title on School set-up",
      async change(h, after) {
        const { renameDesignation } = await setupStaff();
        await admin(h, "rename the post title", () => renameDesignation(h.slug, str(after.designationId), "Dance and Music Teacher"));
      },
    },
  },
  {
    kind: "rename_post_title",
    who: "admin",
    words: "Rename the post title Driver to Bus Driver",
    call: { tool: "change_post_title", input: { do: "rename", title: "Driver", name: "Bus Driver" } },
    colleague: {
      who: "admin",
      does: "the admin renames it again on School set-up",
      async change(h, after) {
        const { renameDesignation } = await setupStaff();
        await admin(h, "rename the post title", () => renameDesignation(h.slug, str(after.designationId), "School Driver"));
      },
    },
    async tidy(h) {
      const { renameDesignation } = await setupStaff();
      await admin(h, "put the name back", async () => renameDesignation(h.slug, await titleId(h, "School Driver"), "Driver"));
    },
  },
  {
    kind: "stop_post_title",
    who: "admin",
    words: "Stop using the post title Gardener",
    call: { tool: "change_post_title", input: { do: "stop", title: "Gardener", name: null } },
    colleague: {
      who: "admin",
      does: "the admin uses it again on School set-up",
      async change(h, after) {
        const { restoreDesignation } = await setupStaff();
        await admin(h, "use the post title again", () => restoreDesignation(h.slug, str(after.designationId)));
      },
    },
  },
  {
    kind: "restore_post_title",
    who: "admin",
    words: "Use the post title Housekeeping again",
    leaves: { columns: { staff_designations: ["archived_at"] }, why: "stopped again, it carries the time Undo stopped it, which no page shows" },
    call: { tool: "change_post_title", input: { do: "restore", title: "Housekeeping", name: null } },
    async prepare(h) {
      const { archiveDesignation } = await setupStaff();
      await admin(h, "stop using Housekeeping", async () => archiveDesignation(h.slug, await titleId(h, "Housekeeping")));
    },
    colleague: {
      who: "admin",
      does: "the admin stops using it again on School set-up",
      async change(h, after) {
        const { archiveDesignation } = await setupStaff();
        await admin(h, "stop using the post title", () => archiveDesignation(h.slug, str(after.designationId)));
      },
    },
    async tidy(h) {
      const { restoreDesignation } = await setupStaff();
      await admin(h, "use Housekeeping again", async () => restoreDesignation(h.slug, await titleId(h, "Housekeeping")));
    },
  },
  {
    kind: "remove_post_title",
    who: "admin",
    words: "Remove the post title Night Watchman",
    call: { tool: "change_post_title", input: { do: "remove", title: "Night Watchman", name: null } },
    cannotUndo: true,
  },

  // School set-up, part 2: who teaches what (./changes/setup-teaching.ts).
  {
    kind: "make_teaching_group",
    who: "admin",
    words: "Make a Hindi group for 4-A called Hindi club",
    call: { tool: "change_teaching_group", input: { do: "make", session: null, group: null, subject: "Hindi", name: "Hindi club", sections: ["4-A"], section: null, add: null, remove: null } },
    again: { tool: "change_teaching_group", input: { do: "make", session: null, group: null, subject: "Hindi", name: "Hindi reading group", sections: ["8-A"], section: null, add: null, remove: null } },
    leaves: { rowsAdded: { teaching_groups: (r) => r.closed_on !== null, teaching_group_sections: true }, why: "Undo closes the group, which the page keeps under Earlier as it keeps every group" },
    colleague: {
      who: "admin",
      does: "the admin gives the new group a teacher on School set-up",
      async change(h, after) {
        const { assignTeacher } = await setupTeaching();
        await admin(h, "give the group a teacher", async () => assignTeacher(h.slug, { groupId: str(after.groupId), staffId: (await staffRow(h, "Sunita Teacher Test")).id, from: "2026-11-07" }));
      },
    },
  },
  {
    kind: "add_group_section",
    who: "admin",
    words: "Add 4-B to the Hindi circle",
    call: { tool: "change_teaching_group", input: { do: "add_section", session: null, group: "Hindi circle", subject: null, name: null, sections: null, section: "4-B", add: null, remove: null } },
    // A group takes Sections of one Class only, and the seed's Class IV has one Section.
    async prepare(h) {
      const { addSection } = await setupClasses();
      await admin(h, "add 4-B", async () => addSection(h.slug, SESSION, await classId(h, "Class IV"), { name: "B", capacity: null }));
      const { createGroup } = await setupTeaching();
      await admin(h, "make the Hindi circle", async () => createGroup(h.slug, { sessionId: SESSION, subjectId: await subjectId(h, "Hindi"), name: "Hindi circle", sectionIds: [SECTION_4A] }));
    },
    cannotUndo: true,
  },
  {
    kind: "set_group_children",
    who: "admin",
    words: "Put Aarav and Diya in the Hindi circle",
    call: { tool: "change_teaching_group", input: { do: "children", session: null, group: "Hindi circle", subject: null, name: null, sections: null, section: null, add: ["Aarav Test", "Diya Test"], remove: null } },
    cannotUndo: true,
  },
  {
    kind: "close_teaching_group",
    who: "admin",
    words: "Close the Hindi circle",
    call: { tool: "change_teaching_group", input: { do: "close", session: null, group: "Hindi circle", subject: null, name: null, sections: null, section: null, add: null, remove: null } },
    cannotUndo: true,
  },
  {
    kind: "assign_teacher",
    who: "admin",
    words: "Sunita Teacher Test teaches Mathematics to 4-A from today",
    call: { tool: "change_teacher", input: { do: "assign", session: null, teacher: "Sunita Teacher Test", group: null, subject: "Mathematics", section: "4-A", on: null } },
    cannotUndo: true,
  },
  {
    kind: "end_teaching",
    who: "admin",
    words: "Tarun Teacher Test no longer teaches Mathematics to 4-A from today",
    call: { tool: "change_teacher", input: { do: "end", session: null, teacher: "Tarun Teacher Test", group: null, subject: "Mathematics", section: "4-A", on: null } },
    cannotUndo: true,
  },

  // School set-up, part 2: Class teachers and the school's other responsibilities (./changes/setup-responsibilities.ts).
  {
    kind: "hand_over_class_teacher",
    who: "admin",
    words: "Tarun Teacher Test is 8-A's Class teacher from today",
    call: { tool: "change_class_teacher", input: { do: "set", session: null, section: "8-A", person: "Tarun Teacher Test", on: null } },
    cannotUndo: true,
  },
  {
    kind: "give_class_teacher",
    who: "admin",
    words: "Sunita Teacher Test is 9-A's Class teacher",
    call: { tool: "change_class_teacher", input: { do: "set", session: null, section: "9-A", person: "Sunita Teacher Test", on: null } },
    cannotUndo: true,
    async prepare(h) {
      const { addSection } = await setupClasses();
      await admin(h, "add 9-A", async () => addSection(h.slug, SESSION, await classId(h, "Class IX"), { name: "A", capacity: null }));
    },
  },
  {
    kind: "add_responsibility_kind",
    who: "admin",
    words: "Add Sports in-charge to the school's responsibilities",
    call: { tool: "change_responsibility_list", input: { do: "add", responsibility: "Sports in-charge" } },
  },
  {
    kind: "give_responsibility",
    who: "admin",
    words: "Sunita Teacher Test is the Sports in-charge",
    call: { tool: "change_responsibility", input: { do: "give", session: null, responsibility: "Sports in-charge", person: "Sunita Teacher Test", section: null, className: null, subject: null, classes: null, departments: null, on: null } },
    cannotUndo: true,
    // The card before it put the responsibility on the list and took it off again.
    async prepare(h) {
      const { addResponsibilityKind } = await setupResponsibilities();
      await admin(h, "add Sports in-charge", () => addResponsibilityKind(h.slug, { label: "Sports in-charge" }));
    },
  },
  {
    kind: "end_responsibility",
    who: "admin",
    words: "Sunita Teacher Test is no longer the Sports in-charge",
    call: { tool: "change_responsibility", input: { do: "end", session: null, responsibility: "Sports in-charge", person: "Sunita Teacher Test", section: null, className: null, subject: null, classes: null, departments: null, on: null } },
    cannotUndo: true,
  },
  {
    kind: "responsibility_in_use",
    who: "admin",
    words: "Stop using the Sports in-charge responsibility",
    call: { tool: "change_responsibility_list", input: { do: "stop", responsibility: "Sports in-charge" } },
  },
  {
    kind: "remove_responsibility_kind",
    who: "admin",
    words: "Remove the Garden in-charge responsibility",
    call: { tool: "change_responsibility_list", input: { do: "remove", responsibility: "Garden in-charge" } },
    // Only a responsibility no one has ever held comes off the list.
    async prepare(h) {
      const { addResponsibilityKind } = await setupResponsibilities();
      await admin(h, "add Garden in-charge", () => addResponsibilityKind(h.slug, { label: "Garden in-charge" }));
    },
    cannotUndo: true,
  },

  // School set-up, part 2: kinds of account and one person's abilities (./changes/setup-kinds.ts).
  {
    kind: "make_kind",
    who: "admin",
    words: "Add a Sports coach kind of account who sees attendance for their own Sections",
    leaves: { rowsAdded: { staff_kinds: (r) => r.status === "retired" }, why: "a kind of account is never deleted: Undo retires it" },
    call: { tool: "change_kind_of_account", input: { do: "add", kind: null, name: "Sports coach", description: "Coaches the school's teams.", reach: "own", can: ["attendance.see"], add: null, remove: null } },
    again: { tool: "change_kind_of_account", input: { do: "add", kind: null, name: "Music teacher", description: "Teaches music.", reach: "own", can: ["attendance.see"], add: null, remove: null } },
    colleague: {
      who: "admin",
      does: "the admin changes what the new kind can do on School set-up",
      async change(h, after) {
        const { updateKind } = await setupKinds();
        await admin(h, "change the kind", () => updateKind(h.slug, str(after.kindId), { name: "Music teacher", description: "Teaches music.", codes: ["attendance.see", "marks.see_published"], reach: "own" }));
      },
    },
  },
  {
    kind: "change_kind",
    who: "admin",
    words: "Let the Accounts kind send notices",
    leaves: { columns: { staff_kinds: ["version", "approved_by"] }, why: "a kind's version counts every save, Undo's too, and names the admin who saved it" },
    call: { tool: "change_kind_of_account", input: { do: "change", kind: "Accounts", name: null, description: null, reach: null, can: null, add: ["notices.send"], remove: null } },
    colleague: {
      who: "admin",
      does: "the admin changes the kind again on School set-up",
      async change(h, after) {
        const { updateKind } = await setupKinds();
        const now = after.now as { name?: string; description?: string; codes?: string[]; reach?: string } | undefined;
        await admin(h, "change the kind", () => updateKind(h.slug, str(after.kindId), { name: now?.name ?? "Accounts", description: now?.description ?? "", codes: [...(now?.codes ?? []), "attendance.see"], reach: now?.reach }));
      },
    },
  },
  {
    kind: "reset_kind",
    who: "admin",
    words: "Put the Accounts kind back to Rahat's default",
    leaves: { columns: { staff_kinds: ["version", "approved_by"] }, why: "a kind's version counts every save, Undo's too, and names the admin who saved it" },
    call: { tool: "change_kind_of_account", input: { do: "back_to_default", kind: "Accounts", name: null, description: null, reach: null, can: null, add: null, remove: null } },
  },
  {
    kind: "kind_in_use",
    who: "admin",
    words: "Retire the Transport kind of account",
    call: { tool: "change_kind_of_account", input: { do: "retire", kind: "Transport", name: null, description: null, reach: null, can: null, add: null, remove: null } },
    colleague: {
      who: "admin",
      does: "the admin uses the kind again on School set-up",
      async change(h, after) {
        const { restoreKind } = await setupKinds();
        await admin(h, "use the kind again", () => restoreKind(h.slug, str(after.kindId)));
      },
    },
  },
  {
    kind: "give_ability",
    who: "admin",
    words: "Let Sunita Teacher Test send notices to the whole school",
    call: { tool: "change_ability", input: { do: "give", person: "Sunita Teacher Test", ability: "notices.send", where: "school", classes: null, section: null, on: null } },
    cannotUndo: true,
  },
  {
    kind: "end_ability",
    who: "admin",
    words: "End Sunita Teacher Test's ability to send notices",
    call: { tool: "change_ability", input: { do: "end", person: "Sunita Teacher Test", ability: "notices.send", where: null, classes: null, section: null, on: null } },
    cannotUndo: true,
  },

  // School set-up, part 2: the school's settings and welcome guide (./changes/setup-settings.ts).
  {
    kind: "set_class_word",
    who: "admin",
    words: "Call Classes Grades",
    leaves: { rowsAdded: { school_settings: (r) => r.key === "term_for_class" && r.value === "Class" }, why: "Undo saves the word Class back, Rahat's own default, so the school's settings now name it" },
    call: { tool: "change_school_settings", input: { do: "class_word", classWord: "Grade", renameClasses: false, sectionWord: null, passMark: null, name: null, board: null, udise: null } },
    colleague: {
      who: "admin",
      does: "the admin chooses Standard on School set-up",
      async change(h) {
        const { saveClassWord } = await setupSettings();
        await admin(h, "choose Standard", () => saveClassWord(h.slug, "Standard", { renameClasses: false }));
      },
    },
    async tidy(h) {
      const { saveClassWord } = await setupSettings();
      await admin(h, "put Class back", () => saveClassWord(h.slug, "Class", { renameClasses: false }));
    },
  },
  {
    kind: "set_section_word",
    who: "admin",
    words: "Call Sections Divisions",
    leaves: { rowsAdded: { school_settings: (r) => r.key === "term_for_section" && r.value === "Section" }, why: "Undo saves the word Section back, Rahat's own default, so the school's settings now name it" },
    call: { tool: "change_school_settings", input: { do: "section_word", classWord: null, renameClasses: null, sectionWord: "Division", passMark: null, name: null, board: null, udise: null } },
  },
  {
    kind: "set_pass_mark",
    who: "admin",
    words: "Set the pass mark to 40%",
    call: { tool: "change_school_settings", input: { do: "pass_mark", classWord: null, renameClasses: null, sectionWord: null, passMark: 40, name: null, board: null, udise: null } },
    colleague: {
      who: "admin",
      does: "the admin sets another pass mark on School set-up",
      async change(h) {
        const { savePassMark } = await setupSettings();
        await admin(h, "set the pass mark", () => savePassMark(h.slug, "35"));
      },
    },
    async tidy(h) {
      const { removePassMark } = await setupSettings();
      await admin(h, "remove the pass mark", () => removePassMark(h.slug));
    },
  },
  {
    kind: "set_school_details",
    who: "admin",
    words: "Our board is CBSE",
    call: { tool: "change_school_settings", input: { do: "details", classWord: null, renameClasses: null, sectionWord: null, passMark: null, name: null, board: "CBSE", udise: null } },
    colleague: {
      who: "admin",
      does: "the admin changes the board on School set-up",
      async change(h) {
        const { saveSchoolDetails } = await setupSettings();
        await admin(h, "change the board", () => saveSchoolDetails(h.slug, { name: "Dev School (local only)", board: "ICSE", udise: "" }));
      },
    },
    async tidy(h) {
      const { saveSchoolDetails } = await setupSettings();
      await admin(h, "put the details back", () => saveSchoolDetails(h.slug, { name: "Dev School (local only)", board: "", udise: "" }));
    },
  },
  {
    kind: "save_welcome_guide",
    who: "admin",
    words: "Put our timings in the welcome guide: 8:00 am to 2:00 pm",
    leaves: { rowsAdded: { school_welcome_guides: (r) => ["timings", "first_day", "uniform", "contacts"].every((part) => !r[part]) }, why: "Undo saves the guide back empty, which every page shows as not written yet" },
    call: { tool: "write_welcome_guide", input: { timings: "School runs from 8:00 am to 2:00 pm.", first_day: null, uniform: null, contacts: null } },
    colleague: {
      who: "admin",
      does: "the admin edits the welcome guide on School set-up",
      async change(h) {
        const { saveWelcomeGuide } = await import("@/app/actions/setup-welcome-guide");
        await admin(h, "edit the guide", () => saveWelcomeGuide(h.slug, { timings: "School runs from 8:00 am to 2:30 pm.", first_day: "", uniform: "", contacts: "" }));
      },
    },
  },

  // School set-up, part 2: the session's calendar (./changes/setup-calendar.ts).
  {
    kind: "set_saturdays",
    variant: "the whole school's first",
    who: "admin",
    words: "The second and fourth Saturdays are off",
    call: { tool: "change_saturdays", input: { session: null, className: null, saturdays: "second_fourth_off" } },
    cannotUndo: true,
  },
  {
    kind: "set_saturdays",
    variant: "changed later",
    who: "admin",
    words: "Every Saturday is a school day",
    leaves: { rowsAdded: { calendar_weeks: true }, columns: { calendar_weeks: ["removed_at", "removed_by"] }, why: "the calendar keeps every week it held: Undo saves the Saturdays as they were in a new row and marks the card's row removed" },
    call: { tool: "change_saturdays", input: { session: null, className: null, saturdays: "all" } },
    colleague: {
      who: "admin",
      does: "the admin sets the Saturdays again on School set-up",
      async change(h) {
        const { saveCalendarWeek } = await setupCalendar();
        await admin(h, "set the Saturdays", () => saveCalendarWeek(h.slug, { sessionId: SESSION, classLevelId: null, saturdays: "first_third_off" }));
      },
    },
  },
  {
    kind: "save_calendar_day",
    variant: "a day added",
    who: "admin",
    words: "The school is closed on 20 November for a rain day",
    call: { tool: "change_calendar_day", input: { do: "add", session: null, day: null, on: null, kind: "closed", name: "Rain day", startsOn: "2026-11-20", endsOn: null, wholeSchool: true, classes: null, marksDueOn: null, tell: false } },
    again: { tool: "change_calendar_day", input: { do: "add", session: null, day: null, on: null, kind: "closed", name: "Storm day", startsOn: "2026-11-27", endsOn: null, wholeSchool: true, classes: null, marksDueOn: null, tell: false } },
    leaves: { rowsAdded: { calendar_days: (r) => r.removed_at !== null }, why: "the calendar keeps every day it held: Undo marks the card's day removed" },
    colleague: {
      who: "admin",
      does: "the admin moves the day on School set-up",
      async change(h) {
        const { saveCalendarDay } = await setupCalendar();
        const day = await one<{ id: string }>(h, "select id from public.calendar_days where school_id = $1 and name = 'Storm day' and removed_at is null", [h.schoolId]);
        await admin(h, "move the day", () => saveCalendarDay(h.slug, { sessionId: SESSION, replaces: day.id, kind: "closed", name: "Storm day", startsOn: "2026-11-28", endsOn: "2026-11-28", wholeSchool: true, classLevelIds: [], marksDueOn: "" }));
      },
    },
  },
  {
    kind: "save_calendar_day",
    variant: "a day moved",
    who: "admin",
    words: "Move the Science fair to 6 December",
    call: { tool: "change_calendar_day", input: { do: "change", session: null, day: "Science fair", on: null, kind: null, name: null, startsOn: "2026-12-06", endsOn: null, wholeSchool: null, classes: null, marksDueOn: null, tell: false } },
    again: { tool: "change_calendar_day", input: { do: "change", session: null, day: "Book fair", on: null, kind: null, name: null, startsOn: "2026-12-16", endsOn: null, wholeSchool: null, classes: null, marksDueOn: null, tell: false } },
    async prepare(h) {
      const { saveCalendarDay } = await setupCalendar();
      for (const [name, on] of [["Science fair", "2026-12-05"], ["Book fair", "2026-12-15"]] as const) {
        await admin(h, `add ${name}`, () => saveCalendarDay(h.slug, { sessionId: SESSION, replaces: null, kind: "event", name, startsOn: on, endsOn: on, wholeSchool: true, classLevelIds: [], marksDueOn: "" }));
      }
    },
    leaves: {
      rowsAdded: { calendar_days: (r) => r.removed_at !== null || (r.name === "Science fair" && r.starts_on === "2026-12-05") },
      columns: { calendar_days: ["removed_at", "removed_by"] },
      why: "the calendar keeps every day it held: Undo saves the day as it was in a new row, and the card's row stays marked replaced",
    },
    colleague: {
      who: "admin",
      does: "the admin moves the day again on School set-up",
      async change(h) {
        const { saveCalendarDay } = await setupCalendar();
        const day = await one<{ id: string }>(h, "select id from public.calendar_days where school_id = $1 and name = 'Book fair' and removed_at is null", [h.schoolId]);
        await admin(h, "move the day", () => saveCalendarDay(h.slug, { sessionId: SESSION, replaces: day.id, kind: "event", name: "Book fair", startsOn: "2026-12-17", endsOn: "2026-12-17", wholeSchool: true, classLevelIds: [], marksDueOn: "" }));
      },
    },
  },
  {
    kind: "remove_calendar_day",
    who: "admin",
    words: "Take Sports day off the calendar",
    call: { tool: "change_calendar_day", input: { do: "remove", session: null, day: "Sports day", on: null, kind: null, name: null, startsOn: null, endsOn: null, wholeSchool: null, classes: null, marksDueOn: null, tell: false } },
    async prepare(h) {
      const { saveCalendarDay } = await setupCalendar();
      await admin(h, "add Sports day", () => saveCalendarDay(h.slug, { sessionId: SESSION, replaces: null, kind: "event", name: "Sports day", startsOn: "2026-12-12", endsOn: "2026-12-12", wholeSchool: true, classLevelIds: [], marksDueOn: "" }));
    },
    leaves: {
      rowsAdded: { calendar_days: (r) => r.name === "Sports day" && r.removed_at === null },
      columns: { calendar_days: ["removed_at", "removed_by"] },
      why: "the calendar keeps every day it held: Undo puts the day back as a new day like it, and the one taken off stays marked removed",
    },
  },

  // Entry-level admissions, on the scheme the first of these plants (./changes/entry-level.ts). The
  // session is named: by now an earlier case has added 2027-28, which the bar would take to be the one meant.
  {
    kind: "check_entry_claims",
    who: "office",
    words: "Check the Nursery claims against our records",
    call: { tool: "check_entry_claims", input: { session: "2026-27" } },
    async prepare(h) {
      await plantEntry(h);
    },
    cannotUndo: true,
  },
  {
    kind: "decide_entry_claim",
    who: "office",
    words: "Accept Kabir Mehra's distance claim",
    call: { tool: "decide_entry_claim", input: { application: "Kabir Mehra", claim: "distance", decision: "accept", reason: null, band: null, note: null } },
    again: { tool: "decide_entry_claim", input: { application: "Meera Joshi", claim: "distance", decision: "accept", reason: null, band: null, note: null } },
    colleague: {
      who: "office",
      does: "the office refuses the claim on the Claims page",
      async change(h) {
        const { decideClaim } = await entryClaims();
        const claim = await claimOf(h, (await plantEntry(h)).apps.Meera, "distance");
        ok("refuse the claim", await h.act("office", () => decideClaim(h.slug, claim.id, claim.status, "refused", "no_proof", "", null)));
      },
    },
  },
  {
    kind: "answer_admission_question",
    who: "office",
    words: "Tell Riya Kapoor's family the school bus comes to Pitampura",
    call: { tool: "answer_admission_question", input: { application: "Riya Kapoor", question: null, answer: "Yes, the school bus comes to Pitampura every morning." } },
    // A family's question, as the parent's page saves it.
    async prepare(h) {
      const { apps } = await plantEntry(h);
      await h.sql("insert into public.admission_questions (school_id, application_id, round, question) values ($1, $2, 'first', 'Does the school bus come to Pitampura?')", [h.schoolId, apps.Riya]);
    },
    cannotUndo: true,
  },
  {
    kind: "build_entry_list",
    who: "office",
    words: "Build the Nursery list",
    call: { tool: "build_entry_list", input: { session: "2026-27", className: "Nursery" } },
    // Every claim decided first, as the Lists page asks.
    async prepare(h) {
      const { decideClaim } = await entryClaims();
      const { apps } = await plantEntry(h);
      for (const id of Object.values(apps)) {
        for (const c of await h.sql<{ id: string; status: string }>("select id, status from public.admission_application_claims where application_id = $1 and status <> 'accepted'", [id])) {
          ok("accept the claim", await h.act("office", () => decideClaim(h.slug, c.id, c.status, "accepted", null, "", null)));
        }
      }
    },
    cannotUndo: true,
  },
  {
    kind: "end_entry_offer",
    who: "office",
    words: "Riya Kapoor's family turned the seat down",
    call: { tool: "end_entry_offer", input: { application: "Riya Kapoor", reason: "turned_down", claim: null, note: null } },
    // The forms closed, the list published and its day come, as the Lists page does once they have.
    async prepare(h) {
      const { scheme, nursery } = await plantEntry(h);
      await h.sql("update public.entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'forms_open'", [scheme, dayFromToday(-5)]);
      await h.sql("update public.entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'forms_close'", [scheme, dayFromToday(-1)]);
      await h.sql("update public.entry_scheme_steps set starts_on = $2 where scheme_id = $1 and step = 'first_list'", [scheme, dayFromToday(0)]);
      const list = await one<{ id: string; seen: string }>(h, "select id, built_at::text as seen from public.entry_lists where scheme_id = $1 and class_level_id = $2 order by built_at desc limit 1", [scheme, nursery]);
      const { publishList } = await import("@/app/actions/entry-lists");
      ok("publish the list", await h.act("office", () => publishList(h.slug, list.id, list.seen)));
    },
    cannotUndo: true,
  },
];
