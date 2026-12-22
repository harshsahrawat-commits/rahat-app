/**
 * Rahat's own line for each lookup: what the person reads while Rahat
 * works, in place of "Rahat is looking…" ("Reading 4-A's register for
 * today…"). The owner asked on 6 November 2026 for the wait to feel shorter
 * by showing what Rahat is doing, with two ways tried side by side before
 * the pick: these lines, and Claude's own progress notes between lookups.
 * After the thinking-line test the owner picked these lines, in English
 * whatever the question's language (7 November 2026). They cost nothing and
 * add no wait: plain text filled in as the lookup starts, no model call.
 *
 * One line for every tool a member of staff or a parent is offered, filled
 * in from what the model asked the tool for, so it says only what Rahat is
 * really doing: a name, a Section and a day, never a guess. The model never
 * writes these words. A tool that proposes a card says it is preparing it,
 * since nothing changes until the person approves (tools/shape.ts).
 * doing.test.ts fails for a tool with no line of its own.
 *
 * Pure, and with nothing that runs only on the server.
 */

/** Said for a tool with no line of its own, as the bar said before. */
export const DOING_FALLBACK = "Rahat is looking…";

type Input = Record<string, unknown>;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A short piece of what the model asked for, on one line, or null when there is none. */
function value(input: Input, key: string): string | null {
  const v = input[key];
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v !== "string") return null;
  const one = v.replace(/[\s"“”]+/g, " ").trim();
  if (one.length === 0) return null;
  return one.length > 40 ? `${one.slice(0, 39).trimEnd()}…` : one;
}

/** "Aarav's", or "Class IV's". */
const whose = (name: string) => `${name}'s`;

function parts(iso: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? { y, m, d } : null;
}

function shift(iso: string, days: number): string {
  const t = new Date(`${iso}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}

/** A day as the person would say it: "today", "yesterday", "4 November", "4 November 2025". */
export function dayInWords(iso: string, today: string | null): string | null {
  const p = parts(iso);
  if (!p) return null;
  if (today && parts(today)) {
    if (iso === today) return "today";
    if (iso === shift(today, -1)) return "yesterday";
    if (iso === shift(today, 1)) return "tomorrow";
  }
  const sameYear = today !== null && parts(today)?.y === p.y;
  return `${p.d} ${MONTHS[p.m - 1]}${sameYear || today === null ? "" : ` ${p.y}`}`;
}

/** "for today", "from 1 to 31 October", "from 28 October to 3 November", or "" when the days are not dates. */
function span(input: Input, fromKey: string, toKey: string, today: string | null): string {
  const from = value(input, fromKey);
  const to = value(input, toKey);
  const a = from ? dayInWords(from, today) : null;
  const b = to ? dayInWords(to, today) : null;
  if (a && (!b || from === to)) return ` for ${a}`;
  if (!a || !b) return "";
  const pa = parts(from!)!;
  const pb = parts(to!)!;
  if (pa.y === pb.y && pa.m === pb.m && !/^(today|yesterday|tomorrow)$/.test(a) && !/^(today|yesterday|tomorrow)$/.test(b)) {
    return ` from ${pa.d} to ${b}`;
  }
  return ` from ${a} to ${b}`;
}

/** Each tool's line, from its input and today's date at the school (YYYY-MM-DD). */
const LINES: Record<string, (i: Input, today: string | null) => string> = {
  // ── Shared reads ─────────────────────────────────────────────────────────
  find_child: (i) => (value(i, "name") ? `Looking for ${value(i, "name")} on the register…` : "Looking for the child on the register…"),
  section_children: (i) => (value(i, "section") ? `Reading the children in ${value(i, "section")}…` : "Reading the children in the Section…"),
  school_calendar: (i, t) => `Reading the school calendar${span(i, "from", "to", t)}…`,

  // ── The diary ────────────────────────────────────────────────────────────
  add_to_diary: () => "Preparing an entry for your diary…",

  // ── Reminders ────────────────────────────────────────────────────────────
  set_reminder: () => "Preparing your reminder…",

  // ── My calendar ──────────────────────────────────────────────────────────
  my_calendar: (i, t) => `Reading your calendar${span(i, "from", "to", t)}…`,
  add_to_calendar: (i) => (value(i, "title") ? `Preparing ${value(i, "title")} for your calendar…` : "Preparing the meeting for your calendar…"),
  cancel_meeting: (i) => (value(i, "meeting") ? `Finding ${value(i, "meeting")} on your calendar…` : "Finding the meeting on your calendar…"),

  // ── Documents ────────────────────────────────────────────────────────────
  my_documents: (i) => (value(i, "find") ? `Looking for "${value(i, "find")}" in your Workspace…` : "Looking through your Workspace…"),
  read_file: (i) => {
    const file = value(i, "file");
    if (file === null) return "Reading the document on your screen…";
    // An id from my_documents names nothing a person would read.
    return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(file) ? "Reading the document…" : `Reading "${file}"…`;
  },
  create_file: (i) => {
    const kind = value(i, "kind");
    const what = kind === "sheet" ? "sheet" : kind === "slides" ? "presentation" : null;
    if (value(i, "title")) return what ? `Making the ${what} "${value(i, "title")}"…` : `Writing "${value(i, "title")}"…`;
    return what ? `Making your ${what}…` : "Writing your document…";
  },
  edit_text: () => "Changing the document on your screen…",
  edit_cells: () => "Changing the sheet on your screen…",
  add_chart: () => "Adding the chart to the sheet on your screen…",
  edit_slides: () => "Changing the slides on your screen…",
  read_layout: () => "Reading the layout on your screen…",
  change_layout: () => "Changing the draft on your screen…",

  // ── The register ─────────────────────────────────────────────────────────
  section_attendance: (i, t) => {
    const section = value(i, "section");
    const child = value(i, "child");
    if (child && section) return `Reading ${whose(child)} attendance in ${whose(section)} register${span(i, "from", "to", t)}…`;
    return section ? `Reading ${whose(section)} register${span(i, "from", "to", t)}…` : `Reading the register${span(i, "from", "to", t)}…`;
  },
  school_attendance: (i, t) => {
    const day = value(i, "day");
    const when = day ? dayInWords(day, t) : null;
    return `Reading the whole school's attendance${when ? ` for ${when}` : ""}…`;
  },
  // ── Attendance rules (tools/attendance-rules.ts) ─────────────────────────
  attendance_rules: (i, t) => {
    const child = value(i, "child");
    const section = value(i, "section");
    const leave = span(i, "from", "to", t);
    if (child) return `Counting ${whose(child)} attendance against the rules${leave ? `, with a leave${leave}` : ""}…`;
    return section ? `Counting ${whose(section)} children against the attendance rules…` : "Counting the children against the attendance rules…";
  },
  mark_register: (i, t) => {
    const section = value(i, "section");
    const day = value(i, "day");
    const when = day ? dayInWords(day, t) : null;
    return `Preparing ${section ? whose(section) : "the"} register${when ? ` for ${when}` : ""}…`;
  },

  // ── Marks ────────────────────────────────────────────────────────────────
  my_tests: (i) => (value(i, "group") ? `Finding your ${value(i, "group")} tests…` : "Finding your tests…"),
  test_marks: () => "Reading the test's mark sheet…",
  save_marks: () => "Preparing the marks to save…",
  published_results: (i) => {
    const names = (Array.isArray(i.sections) ? i.sections : []).map((x) => value({ x }, "x")).filter((x): x is string => x !== null);
    const what = value(i, "test") ?? value(i, "subject");
    const results = `${what ? `${what} ` : ""}results`;
    if (names.length === 1) return `Reading ${whose(names[0]!)} ${results}…`;
    if (names.length === 0) return `Reading the school's ${results}…`;
    const of = names.length <= 3 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : `${names.length} Sections and Classes`;
    return `Reading the ${results} of ${of}…`;
  },

  // ── Notices ──────────────────────────────────────────────────────────────
  notices_for_me: () => "Reading the notices that reached you…",
  sent_notices: () => "Reading the notices you sent…",
  draft_notice: () => "Writing the notice…",

  // ── Messages ─────────────────────────────────────────────────────────────
  my_messages: () => "Reading your messages…",
  read_message: () => "Reading the conversation…",
  // "to" is the person's own words for whom ("the office", "Mr Verma"), not yet matched to anyone.
  draft_message: (i) => (value(i, "to") ? `Writing the message to ${value(i, "to")}…` : "Writing the message…"),
  draft_reply: () => "Writing the reply…",

  // ── Cover ────────────────────────────────────────────────────────────────
  report_absence: () => "Checking your lessons…",
  arrange_cover: () => "Reading who is away and who is free…",
  section_timetable: (i) => (value(i, "section") ? `Reading ${value(i, "section")}'s timetable…` : "Reading the Section's timetable…"),

  // ── Leave ────────────────────────────────────────────────────────────────
  my_leave: () => "Reading your leave…",
  who_is_on_leave: () => "Checking who is on leave…",
  apply_for_leave: () => "Preparing your leave application…",

  // ── School rules ─────────────────────────────────────────────────────────
  school_rules: () => "Reading your school's rules…",

  // ── My pay ───────────────────────────────────────────────────────────────
  // "2026-10" is October's salary: the year is said only when it is not this one, as a day is.
  my_pay: (i, t) => {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value(i, "month") ?? "");
    if (!m) return "Reading your pay…";
    const sameYear = t !== null && t.slice(0, 4) === m[1];
    return `Reading your pay for ${MONTHS[Number(m[2]) - 1]}${sameYear ? "" : ` ${m[1]}`}…`;
  },

  // ── The office ───────────────────────────────────────────────────────────
  applications: (i) => {
    const search = value(i, "search");
    const className = value(i, "className");
    if (search) return `Looking for ${search} among the applications…`;
    return className ? `Reading the applications for ${className}…` : "Reading the applications…";
  },
  application: (i) => (value(i, "application") ? `Reading ${whose(value(i, "application")!)} application…` : "Reading the application…"),
  parent_sign_ins: (i) => (value(i, "child") ? `Checking ${whose(value(i, "child")!)} parents' sign-ins…` : "Checking the parents' sign-ins…"),
  move_application: (i) => (value(i, "application") ? `Preparing a move for ${whose(value(i, "application")!)} application…` : "Preparing a move for the application…"),
  record_test_result: (i) => (value(i, "application") ? `Preparing ${whose(value(i, "application")!)} test result…` : "Preparing the test result…"),
  give_parent_sign_in: (i) => (value(i, "child") ? `Preparing a Rahat sign-in for ${whose(value(i, "child")!)} parent…` : "Preparing a parent's Rahat sign-in…"),
  accept_application: (i) => (value(i, "application") ? `Preparing ${whose(value(i, "application")!)} admission…` : "Preparing the admission…"),

  // ── Entry-level admissions ───────────────────────────────────────────────
  entry_level: () => "Checking where entry-level admissions stand…",
  entry_claims: (i) => {
    const application = value(i, "application");
    const className = value(i, "className");
    if (application) return `Reading the claims on ${whose(application)} application…`;
    return className ? `Reading the entry-level claims for ${className}…` : "Reading the entry-level claims…";
  },
  admission_questions: () => "Reading the families' questions about their points…",
  check_entry_claims: () => "Preparing Rahat's checks on the claims…",
  decide_entry_claim: (i) => (value(i, "application") ? `Preparing the decision on ${whose(value(i, "application")!)} claim…` : "Preparing the decision on the claim…"),
  build_entry_list: (i) => (value(i, "className") ? `Preparing the next list for ${value(i, "className")}…` : "Preparing the next entry-level list…"),
  end_entry_offer: (i) => (value(i, "application") ? `Preparing to end ${whose(value(i, "application")!)} offered seat…` : "Preparing to end the offered seat…"),
  answer_admission_question: (i) => (value(i, "application") ? `Preparing an answer for ${whose(value(i, "application")!)} family…` : "Preparing an answer for the family…"),

  // ── School set-up ────────────────────────────────────────────────────────
  school_structure: () => "Reading the school's sessions, Classes and Sections…",
  change_session: () => "Preparing a change to the school's sessions…",
  change_term: () => "Preparing a change to the terms…",
  change_class: () => "Preparing a change to the school's Classes…",
  change_section: () => "Preparing a change to the Sections…",
  add_in_bulk: () => "Preparing the changes to School set-up…",
  school_subjects: (i) => (value(i, "className") ? `Reading the subjects for ${value(i, "className")}…` : "Reading the school's subjects…"),
  change_subject: () => "Preparing a change to the school's subjects…",
  class_subjects: (i) => (value(i, "className") ? `Preparing how ${value(i, "className")} is taught its subjects…` : "Preparing how a Class is taught its subjects…"),
  school_staff: (i) => (value(i, "person") ? `Reading ${whose(value(i, "person")!)} details on the staff list…` : "Reading the staff list…"),
  change_staff: (i) => (value(i, "person") ? `Preparing a change to ${whose(value(i, "person")!)} details…` : value(i, "name") ? `Preparing ${whose(value(i, "name")!)} place on the staff…` : "Preparing a change to the staff list…"),
  change_post_title: () => "Preparing a change to the post titles…",
  who_teaches_what: (i) => {
    const section = value(i, "section");
    const teacher = value(i, "teacher");
    const group = value(i, "group");
    if (group) return `Reading who is in ${group}…`;
    if (section) return `Reading who teaches what in ${section}…`;
    return teacher ? `Reading what ${teacher} teaches…` : "Reading who teaches what…";
  },
  change_teacher: (i) => (value(i, "teacher") ? `Preparing a change to what ${value(i, "teacher")} teaches…` : "Preparing a change to who teaches what…"),
  change_teaching_group: (i) => (value(i, "do") === "children" && value(i, "group") ? `Preparing the children of ${value(i, "group")}…` : "Preparing a change to the teaching groups…"),
  school_responsibilities: (i) => {
    const section = value(i, "section");
    const person = value(i, "person");
    if (section) return `Reading the responsibilities for ${section}…`;
    return person ? `Reading ${whose(person)} responsibilities…` : "Reading the Class teachers and responsibilities…";
  },
  change_class_teacher: (i) => (value(i, "section") ? `Preparing ${whose(value(i, "section")!)} Class teacher…` : "Preparing a change of Class teacher…"),
  change_responsibility: (i) => (value(i, "person") ? `Preparing ${whose(value(i, "person")!)} responsibility…` : "Preparing a change to a responsibility…"),
  change_responsibility_list: () => "Preparing a change to the list of responsibilities…",
  kinds_of_account: (i) => {
    const kind = value(i, "kind");
    const person = value(i, "person");
    if (kind) return `Reading what the ${kind} kind of account can do…`;
    return person ? `Reading ${whose(person)} kind of account…` : "Reading the school's kinds of account…";
  },
  change_kind_of_account: (i) => (value(i, "kind") ? `Preparing a change to the ${value(i, "kind")} kind of account…` : value(i, "name") ? `Preparing the ${value(i, "name")} kind of account…` : "Preparing a change to a kind of account…"),
  // Fit my school's reading (lib/fit/reading.ts): the request goes against a rule that protects people at every school.
  fit_not_possible: () => "Checking the rules that protect people at every school…",
  change_ability: (i) => (value(i, "person") ? `Preparing a change to ${whose(value(i, "person")!)} abilities…` : "Preparing a change to an ability…"),
  school_settings: () => "Reading the school's settings…",
  change_school_settings: () => "Preparing a change to the school's settings…",
  write_welcome_guide: () => "Preparing the welcome guide…",
  session_calendar: (i) => (value(i, "session") ? `Reading the ${value(i, "session")} calendar…` : "Reading this session's calendar…"),
  change_saturdays: () => "Preparing the Saturdays on the calendar…",
  change_calendar_day: (i) => (value(i, "name") ? `Preparing ${value(i, "name")} on the calendar…` : "Preparing a change to the calendar…"),
  school_departments: (i) => {
    const department = value(i, "department");
    const person = value(i, "person");
    if (person) return `Reading ${whose(person)} departments…`;
    return department ? `Reading who is in ${department}…` : "Reading the school's departments…";
  },
  change_department: (i) => (value(i, "department") ? `Preparing a change to ${value(i, "department")}…` : value(i, "name") ? `Preparing the ${value(i, "name")} department…` : "Preparing a change to the departments…"),
  change_department_member: (i) => {
    const person = value(i, "person");
    const department = value(i, "department");
    if (person && department) return `Preparing ${whose(person)} place in ${department}…`;
    return department ? `Preparing a change to who is in ${department}…` : "Preparing a change to who is in a department…";
  },
  change_department_job: (i) => (value(i, "job") ? `Preparing a change to ${value(i, "job")}…` : value(i, "name") ? `Preparing the job ${value(i, "name")}…` : "Preparing a change to a department's named jobs…"),

  // ── Houses, clubs and teams (tools/clubs.ts) ─────────────────────────────
  houses_clubs_teams: (i) => {
    const group = value(i, "group");
    const child = value(i, "child");
    const section = value(i, "section");
    if (group) return section ? `Reading who from ${section} is in ${group}…` : `Reading ${group}…`;
    return child ? `Reading which house, clubs and teams ${child} is in…` : "Reading the school's houses, clubs and teams…";
  },
  change_house_club_team: (i) => (value(i, "group") ? `Preparing a change to ${value(i, "group")}…` : value(i, "name") ? `Preparing ${value(i, "name")}…` : "Preparing a change to the houses, clubs and teams…"),
  change_house_club_team_children: (i) => (value(i, "group") ? `Preparing the children of ${value(i, "group")}…` : "Preparing who is in it…"),
  change_house_club_team_captain: (i) => (value(i, "group") ? `Preparing the captains of ${value(i, "group")}…` : "Preparing its captains…"),
  give_house_points: () => "Preparing the houses' points…",

  // ── Skills and scheduled tasks ───────────────────────────────────────────
  my_skills: () => "Reading your skills…",
  skill_versions: (i) => (value(i, "skill") ? `Reading the versions of "${value(i, "skill")}"…` : "Reading the skill's versions…"),
  keep_as_skill: (i) => (value(i, "name") ? `Preparing the skill "${value(i, "name")}"…` : "Preparing the skill…"),
  change_skill: (i) => (value(i, "skill") ? `Preparing new steps for "${value(i, "skill")}"…` : "Preparing the skill's new steps…"),
  use_skill_version: (i) => (value(i, "skill") ? `Preparing to use ${value(i, "version") ? `version ${value(i, "version")} of ` : "another version of "}"${value(i, "skill")}"…` : "Preparing to use another version of the skill…"),
  stop_skill: (i) => (value(i, "skill") ? `Preparing to stop "${value(i, "skill")}"…` : "Preparing to stop the skill…"),
  answer_school_skill: (i) => (value(i, "skill") ? `Preparing your answer on "${value(i, "skill")}"…` : "Preparing your answer on the skill…"),
  my_scheduled_tasks: () => "Reading your scheduled tasks…",
  schedule_task: (i) => (value(i, "title") ? `Preparing the scheduled task "${value(i, "title")}"…` : "Preparing the scheduled task…"),
  stop_scheduled_task: (i) => (value(i, "title") ? `Preparing to stop "${value(i, "title")}"…` : "Preparing to stop the scheduled task…"),

  // ── A parent's (tools/parents.ts) ────────────────────────────────────────
  child_results: (i) => {
    const child = value(i, "child");
    const subject = value(i, "subject");
    return `Reading ${child ? whose(child) : "your child's"}${subject ? ` ${subject}` : ""} results…`;
  },
  child_attendance: (i, t) => `Reading ${value(i, "child") ? whose(value(i, "child")!) : "your child's"} attendance${span(i, "from", "to", t)}…`,
  child_attendance_rules: (i, t) => {
    const leave = span(i, "from", "to", t);
    return `Counting ${value(i, "child") ? whose(value(i, "child")!) : "your child's"} attendance against the rules${leave ? `, with a leave${leave}` : ""}…`;
  },
  child_details: (i) => `Reading ${value(i, "child") ? whose(value(i, "child")!) : "your child's"} details…`,
  child_house_clubs_teams: (i) => `Reading ${value(i, "child") ? whose(value(i, "child")!) : "your child's"} house, clubs and teams…`,
  child_documents: (i) => `Reading ${value(i, "child") ? whose(value(i, "child")!) : "your child's"} documents from the school…`,
  child_leave: (i) => `Reading the leave the school holds for ${value(i, "child") ?? "your child"}…`,
  child_remarks: (i) => `Reading what the teachers wrote about ${value(i, "child") ?? "your child"}…`,
  family_notices: (i) => (i.waiting === true ? "Reading the notices still waiting for you…" : value(i, "child") ? `Reading the school's notices for ${value(i, "child")}…` : "Reading the school's notices…"),
  family_calendar: (i, t) => `Reading the school calendar${span(i, "from", "to", t)}…`,
  welcome_guide: () => "Reading the school's welcome guide…",
  my_notes: () => "Reading your diary…",
  add_note_to_diary: () => "Preparing a note for your diary…",
  // ── A parent's Messages (tools/parent-messages.ts) ──────────────────────
  family_messages: () => "Reading your messages with the school…",
  kept_answer: (i) => (value(i, "child") ? `Looking for a teacher's answer to other parents for ${value(i, "child")}…` : "Looking for a teacher's answer to other parents…"),
  family_conversation: () => "Reading the conversation…",
  // "to" is the parent's own words for whom ("the Hindi teacher"), not yet matched to anyone.
  message_school: (i) => (value(i, "to") ? `Writing the message to ${value(i, "to")}…` : "Writing the message…"),
  reply_to_school: () => "Writing the reply…",
};

/** Whether a tool has a line of its own (doing.test.ts holds every tool to it). */
export function hasDoingLine(tool: string): boolean {
  return Object.hasOwn(LINES, tool);
}

/** Rahat's line for a tool the model has just called, with what it asked for. */
export function doingLine(tool: string, input: Input, today: string | null = null): string {
  const line = Object.hasOwn(LINES, tool) ? LINES[tool] : null;
  if (!line) return DOING_FALLBACK;
  try {
    return line(input, today);
  } catch {
    return DOING_FALLBACK;
  }
}
