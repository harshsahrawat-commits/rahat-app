// scripts/school-import/package.mjs
//
// Reads and checks a package in Rahat's school import format
// (docs/school-import-format.md): package.json and one JSON Lines file per
// kind of record. Pure apart from reading files: no database. The loader
// (school-import.mjs) writes only what these checks pass, and the NextGen
// converter's output is checked by the same rules.
//
// A record is checked on its own (its fields, their shapes, the values a
// field allows) and against the package (every reference names a record of
// the right kind, every id is unique within its kind). Problems are listed
// with the kind, the line and the record's id, never thrown one at a time, so
// one run shows everything wrong with a package.

import { createReadStream, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

export const FORMAT = "rahat-school-import/1";

export class PackageRefusal extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = "PackageRefusal";
  }
}

// ── the kinds and their fields ───────────────────────────────────────────────
//
// A field's spec is a short string: its shape, then `?` if it may be left out
// or null. Shapes: id, text, date, moment, time (07:45), bool, int, number, `ref:<kind>`,
// `refs:<kind>` (a list of refs, possibly empty), `enum:a|b|c`, `terms`
// (the list of a session's terms) and `lines` (a payslip's lines).

/** @typedef {Record<string, string>} FieldSpecs */

/** The kinds, in the order the loader writes them. */
export const KINDS = /** @type {const} */ ([
  "sessions",
  "classes",
  "sections",
  "subjects",
  "class_subjects",
  "staff",
  "responsibilities",
  "department_members",
  "groups",
  "teaching",
  "periods",
  "rooms",
  "lessons",
  "children",
  "places",
  "subject_choices",
  "guardians",
  "guardian_links",
  "calendar_weeks",
  "calendar_days",
  "attendance",
  "tests",
  "marks",
  "mark_corrections",
  "remarks",
  "notices",
  "staff_leaves",
  "substitutions",
  "payslips",
]);

/** The kinds a package must hold. */
export const REQUIRED_KINDS = ["sessions", "classes"];

/** The kinds that carry no id of their own, and the fields that name a record instead. */
export const KEYED_BY = /** @type {Record<string, string[]>} */ ({
  attendance: ["child", "day"],
  marks: ["test", "child"],
  mark_corrections: ["test", "child", "at"],
});

/** The kinds of staff account a package may name (docs/staff-kinds.md); the admin is school:create's. */
export const STAFF_KINDS = [
  "principal",
  "teacher",
  "counselor",
  "office",
  "accounts",
  "medical",
  "library_lab",
  "transport",
  "driver",
  "marshal",
  "support",
];

export const ATTENDANCE_STATUSES = ["present", "absent", "approved_leave", "medical_leave"];
export const PLACE_ENDINGS = ["promoted", "repeated", "completed", "withdrawn", "section_changed"];
export const TEST_PARTS = ["theory", "practical", "oral", "project", "internal_assessment"];
export const SATURDAYS = ["all", "none", "second_fourth_off", "first_third_off"];
export const DAY_KINDS = ["closed", "open", "exam", "ptm", "event"];
export const NOTICE_AUDIENCES = ["school", "classes", "section", "child", "staff"];
/** Rahat's own kinds of leave, every school's from its start (docs/leave.md). */
/** Rahat's own work departments (migration 20261120220000), by their key. */
export const DEPARTMENTS = ["finance", "hr", "office", "medical", "sports", "exam_cell", "transport", "library", "it"];

export const LEAVE_TYPES = ["casual", "medical", "earned", "maternity", "paternity", "duty", "without_pay"];

/** @type {Record<string, FieldSpecs>} */
export const FIELDS = {
  sessions: { id: "id", name: "text", starts_on: "date", ends_on: "date", current: "bool?", terms: "terms?" },
  classes: { id: "id", name: "text", short_name: "text", level: "int?", order: "int" },
  sections: { id: "id", session: "ref:sessions", class: "ref:classes", name: "text?", capacity: "int?" },
  subjects: { id: "id", name: "text", short_name: "text?" },
  class_subjects: {
    id: "id",
    session: "ref:sessions",
    class: "ref:classes",
    subject: "ref:subjects",
    taught_to: "enum:whole_section|by_choice",
    choice_block: "text?",
  },
  staff: {
    id: "id",
    full_name: "text",
    kind: `enum:${STAFF_KINDS.join("|")}`,
    designation: "text?",
    joined_on: "date?",
    left_on: "date?",
    email: "text?",
    phone: "text?",
  },
  responsibilities: {
    id: "id",
    staff: "ref:staff",
    code: "text",
    section: "ref?:sections",
    classes: "refs?:classes",
    subject: "ref?:subjects",
    from: "date",
    to: "date?",
    note: "text?",
  },
  groups: {
    id: "id",
    session: "ref:sessions",
    subject: "ref:subjects",
    kind: "enum:whole_section|custom",
    sections: "refs:sections",
    name: "text?",
    closed_on: "date?",
  },
  teaching: { id: "id", staff: "ref:staff", group: "ref:groups", from: "date", to: "date?", note: "text?" },
  periods: { id: "id", session: "ref:sessions", name: "text", starts_at: "time", ends_at: "time" },
  rooms: { id: "id", name: "text" },
  lessons: {
    id: "id",
    session: "ref:sessions",
    period: "ref:periods",
    weekday: "int",
    group: "ref:groups",
    staff: "ref:staff",
    room: "ref?:rooms",
    from: "date",
    to: "date?",
  },
  children: {
    id: "id",
    full_name: "text",
    admission_no: "text?",
    date_of_birth: "date?",
    father_name: "text?",
    mother_name: "text?",
    admitted_on: "date",
    class_on_admission: "ref:classes",
    // What the Rahat team or the list import filled in itself, so certificates hold back exactly that (#1895).
    admitted_on_filled_in: "bool?",
    class_on_admission_filled_in: "bool?",
    left_on: "date?",
    leaving_reason: "text?",
  },
  places: {
    id: "id",
    child: "ref:children",
    section: "ref:sections",
    from: "date",
    to: "date?",
    ended_as: `enum?:${PLACE_ENDINGS.join("|")}`,
    roll_no: "text?",
  },
  subject_choices: {
    id: "id",
    child: "ref:children",
    session: "ref:sessions",
    subject: "ref:subjects",
    group: "ref?:groups",
    from: "date",
    to: "date?",
    exempt: "bool?",
  },
  guardians: { id: "id", full_name: "text", phone: "text?", email: "text?" },
  guardian_links: {
    id: "id",
    child: "ref:children",
    guardian: "ref:guardians",
    relation: "text?",
    primary_contact: "bool?",
    confirmed: "bool?",
  },
  calendar_weeks: {
    id: "id",
    session: "ref:sessions",
    class: "ref?:classes",
    saturdays: `enum:${SATURDAYS.join("|")}`,
  },
  calendar_days: {
    id: "id",
    session: "ref:sessions",
    kind: `enum:${DAY_KINDS.join("|")}`,
    name: "text",
    starts_on: "date",
    ends_on: "date",
    classes: "refs?:classes",
    marks_due_on: "date?",
    replaces: "ref?:calendar_days",
    recorded_at: "moment?",
    removed_at: "moment?",
  },
  attendance: {
    child: "ref:children",
    day: "date",
    status: `enum:${ATTENDANCE_STATUSES.join("|")}`,
    note: "text?",
    marked_by: "ref?:staff",
    marked_at: "moment?",
  },
  tests: {
    id: "id",
    group: "ref:groups",
    term: "text?",
    name: "text",
    part: `enum?:${TEST_PARTS.join("|")}`,
    max_marks: "number",
    held_on: "date",
    marks_due_on: "date?",
    published_at: "moment?",
    published_by: "ref?:staff",
    shared_at: "moment?",
    shared_by: "ref?:staff",
  },
  marks: {
    test: "ref:tests",
    child: "ref:children",
    marks: "number?",
    absent: "bool?",
    note: "text?",
    given_at: "moment?",
  },
  mark_corrections: {
    test: "ref:tests",
    child: "ref:children",
    marks: "number?",
    absent: "bool?",
    at: "moment",
  },
  remarks: {
    id: "id",
    child: "ref:children",
    writer: "ref:staff",
    subject: "ref?:subjects",
    body: "text",
    written_at: "moment",
    shared_at: "moment?",
  },
  notices: {
    id: "id",
    sender: "ref:staff",
    title: "text",
    body: "text?",
    audience: `enum:${NOTICE_AUDIENCES.join("|")}`,
    classes: "refs?:classes",
    section: "ref?:sections",
    child: "ref?:children",
    recipients: "refs:children|staff",
    sent_at: "moment",
  },
  staff_leaves: {
    id: "id",
    staff: "ref:staff",
    type: `enum:${LEAVE_TYPES.join("|")}`,
    starts_on: "date",
    ends_on: "date",
    applied_at: "moment",
    decided_by: "ref?:staff",
    decided_by_admin: "bool?",
    decided_at: "moment",
  },
  substitutions: {
    id: "id",
    lesson: "ref:lessons",
    on_date: "date",
    leave: "ref:staff_leaves",
    staff: "ref:staff",
    confirmed_by: "ref:staff",
    confirmed_at: "moment",
  },
  department_members: {
    id: "id",
    department: `enum:${DEPARTMENTS.join("|")}`,
    staff: "ref:staff",
    from: "date",
    to: "date?",
    head: "bool?",
  },
  payslips: {
    id: "id",
    staff: "ref:staff",
    month: "date",
    lines: "lines",
    gross: "number?",
    deductions: "number?",
    net: "number",
    paid_on: "date?",
    recorded_by: "ref:staff",
    recorded_at: "moment",
  },
};

// ── shapes ───────────────────────────────────────────────────────────────────

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MOMENT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const SOURCE_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const ID_MAX = 200;

/** @param {unknown} v @returns {v is string} */
export function isDate(v) {
  if (typeof v !== "string") return false;
  const m = DATE_RE.exec(v);
  if (!m) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** @param {unknown} v @returns {v is string} */
export function isMoment(v) {
  return typeof v === "string" && MOMENT_RE.test(v) && !Number.isNaN(Date.parse(v)) && isDate(v.slice(0, 10));
}

/**
 * The day a moment fell on in India, where every Rahat school is.
 * @param {string} moment
 */
export function indiaDay(moment) {
  const t = Date.parse(moment) + (5 * 60 + 30) * 60 * 1000;
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * Parse one field spec.
 * @param {string} spec
 * @returns {{ shape: string, optional: boolean, target: string[] | null, values: string[] | null }}
 */
export function parseSpec(spec) {
  const colon = spec.indexOf(":");
  let head = colon === -1 ? spec : spec.slice(0, colon);
  const tail = colon === -1 ? null : spec.slice(colon + 1);
  const optional = head.endsWith("?");
  if (optional) head = head.slice(0, -1);
  return {
    shape: head,
    optional,
    target: head === "ref" || head === "refs" ? (tail ?? "").split("|") : null,
    values: head === "enum" ? (tail ?? "").split("|") : null,
  };
}

/**
 * Problems with one value against its spec; references are checked later,
 * against the package.
 * @param {string} field
 * @param {unknown} value
 * @param {string} spec
 * @returns {string[]}
 */
function checkValue(field, value, spec) {
  const s = parseSpec(spec);
  if (value === undefined || value === null) {
    if (s.shape === "refs" && !s.optional) return [`${field} is missing (a list, possibly empty)`];
    return s.optional ? [] : [`${field} is missing`];
  }
  switch (s.shape) {
    case "id":
      return typeof value === "string" && value.length > 0 && value.length <= ID_MAX
        ? []
        : [`${field} must be text of 1 to ${ID_MAX} characters`];
    case "text":
      return typeof value === "string" && value.trim() !== "" ? [] : [`${field} must be text`];
    case "date":
      return isDate(value) ? [] : [`${field} must be a date like 2026-07-15`];
    case "moment":
      return isMoment(value) ? [] : [`${field} must be a moment like 2026-07-15T15:00:00+05:30`];
    case "time":
      return typeof value === "string" && TIME_RE.test(value) ? [] : [`${field} must be a time of day like 07:45`];
    case "bool":
      return typeof value === "boolean" ? [] : [`${field} must be true or false`];
    case "int":
      return Number.isInteger(value) ? [] : [`${field} must be a whole number`];
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? [] : [`${field} must be a number`];
    case "enum":
      return typeof value === "string" && (s.values ?? []).includes(value)
        ? []
        : [`${field} must be one of ${(s.values ?? []).join(", ")}`];
    case "ref":
      return typeof value === "string" && value.length > 0 ? [] : [`${field} must name a record`];
    case "refs":
      return Array.isArray(value) && value.every((x) => typeof x === "string" && x.length > 0)
        ? []
        : [`${field} must be a list of records`];
    case "terms":
      return checkTerms(field, value);
    case "lines":
      return Array.isArray(value) &&
        value.length >= 1 &&
        value.length <= 40 &&
        value.every(
          (l) =>
            l &&
            typeof l === "object" &&
            Object.keys(l).length === 3 &&
            typeof l.label === "string" &&
            l.label === l.label.trim() &&
            l.label.length >= 1 &&
            l.label.length <= 60 &&
            typeof l.amount === "number" &&
            l.amount >= 0 &&
            l.amount < 10000000 &&
            Math.abs(Math.round(l.amount * 100) - l.amount * 100) < 1e-6 &&
            (l.side === "earning" || l.side === "deduction"),
        )
        ? []
        : [`${field} must be 1 to 40 lines, each a label, an amount in rupees and a side (earning or deduction)`];
    default:
      return [`${field} has an unknown spec ${spec}`];
  }
}

/** @param {string} field @param {unknown} value */
function checkTerms(field, value) {
  if (!Array.isArray(value)) return [`${field} must be a list`];
  /** @type {string[]} */
  const problems = [];
  value.forEach((t, i) => {
    if (typeof t !== "object" || t === null) {
      problems.push(`${field}[${i}] must be a term`);
      return;
    }
    const term = /** @type {Record<string, unknown>} */ (t);
    for (const [k, spec] of Object.entries({ name: "text", starts_on: "date", ends_on: "date" })) {
      problems.push(...checkValue(`${field}[${i}].${k}`, term[k], spec));
    }
  });
  return problems;
}

/**
 * The rules one record of a kind must meet on its own, beyond its fields'
 * shapes: dates in order, a field needed with another.
 * @param {string} kind
 * @param {Record<string, any>} r
 * @returns {string[]}
 */
function checkRules(kind, r) {
  /** @type {string[]} */
  const p = [];
  /** @param {string|null|undefined} a @param {string|null|undefined} b @param {string} msg */
  const order = (a, b, msg) => {
    if (a && b && b < a) p.push(msg);
  };
  switch (kind) {
    case "sessions":
      if (r.starts_on && r.ends_on && r.ends_on <= r.starts_on) p.push("ends_on must be after starts_on");
      for (const t of Array.isArray(r.terms) ? r.terms : []) {
        order(t.starts_on, t.ends_on, `term ${t.name} ends before it starts`);
        if (t.starts_on < r.starts_on || t.ends_on > r.ends_on) p.push(`term ${t.name} falls outside the session`);
      }
      break;
    case "classes":
      if (Number.isInteger(r.level) && (r.level < -3 || r.level > 12)) p.push("level must be from -3 to 12");
      if (typeof r.short_name === "string" && r.short_name.length > 12) p.push("short_name is up to 12 characters");
      break;
    case "class_subjects":
      if (r.taught_to === "by_choice" && !r.choice_block) p.push("a subject taught by choice needs its choice_block");
      if (r.taught_to === "whole_section" && r.choice_block) p.push("a whole-Section subject has no choice_block");
      break;
    case "staff":
      order(r.joined_on, r.left_on, "left_on is before joined_on");
      if (r.phone && !/^[0-9]{10,15}$/.test(r.phone)) p.push("phone must be 10 to 15 digits");
      break;
    case "responsibilities":
    case "teaching":
    case "subject_choices":
      order(r.from, r.to, "to is before from");
      if (kind === "responsibilities" && r.code === "class_teacher" && !r.section) {
        p.push("a Class teacher is Class teacher of a section");
      }
      if (kind === "subject_choices" && r.exempt && r.group) p.push("an exemption has no group");
      if (kind === "subject_choices" && !r.exempt && !r.group) p.push("a subject choice needs its group");
      break;
    case "groups":
      if (r.kind === "whole_section" && Array.isArray(r.sections) && r.sections.length !== 1) {
        p.push("a whole_section group draws from exactly one section");
      }
      if (r.kind === "custom" && !r.name) p.push("a custom group needs its name");
      if (Array.isArray(r.sections) && r.sections.length === 0) p.push("a group draws from at least one section");
      break;
    case "periods":
      if (typeof r.name === "string" && r.name.length > 30) p.push("name is up to 30 characters");
      if (typeof r.starts_at === "string" && typeof r.ends_at === "string" && r.ends_at <= r.starts_at) {
        p.push("ends_at must be after starts_at");
      }
      break;
    case "rooms":
      if (typeof r.name === "string" && (r.name.length > 40 || r.name !== r.name.trim())) {
        p.push("name is up to 40 characters, with no space at either end");
      }
      break;
    case "lessons":
      if (Number.isInteger(r.weekday) && (r.weekday < 1 || r.weekday > 6)) p.push("weekday is 1 (Monday) to 6 (Saturday)");
      order(r.from, r.to, "to is before from");
      break;
    case "staff_leaves":
      order(r.starts_on, r.ends_on, "ends_on is before starts_on");
      if (!!r.decided_by === !!r.decided_by_admin) p.push("give either decided_by or decided_by_admin");
      if (r.applied_at && r.decided_at && r.decided_at < r.applied_at) p.push("decided_at is before applied_at");
      break;
    case "department_members":
      order(r.from, r.to, "to is before from");
      break;
    case "payslips":
      if (r.month && !r.month.endsWith("-01")) p.push("month must be its first day, like 2026-07-01");
      break;
    case "children":
      order(r.admitted_on, r.left_on, "left_on is before admitted_on");
      if (!!r.left_on !== !!r.leaving_reason) p.push("left_on and leaving_reason go together");
      break;
    case "places":
      order(r.from, r.to, "to is before from");
      if (!!r.to !== !!r.ended_as) p.push("to and ended_as go together");
      break;
    case "calendar_days":
      order(r.starts_on, r.ends_on, "ends_on is before starts_on");
      if (r.marks_due_on && r.kind !== "exam") p.push("only an exam has marks_due_on");
      order(r.ends_on, r.marks_due_on, "marks_due_on is before the exam ends");
      break;
    case "tests":
      if (typeof r.max_marks === "number" && r.max_marks <= 0) p.push("max_marks must be above zero");
      if (r.shared_at && !r.published_at) p.push("a test is shared only once published");
      if (r.published_at && r.shared_at && r.shared_at < r.published_at) p.push("shared_at is before published_at");
      order(r.held_on, r.marks_due_on, "marks_due_on is before held_on");
      if (typeof r.name === "string" && r.name.length > 80) p.push("name is up to 80 characters");
      break;
    case "marks":
    case "mark_corrections":
      if (typeof r.marks === "number" && r.marks < 0) p.push("marks cannot be below zero");
      if (r.absent && r.marks != null) p.push("an absent child has no marks");
      break;
    case "remarks":
      if (typeof r.body === "string" && (r.body.length > 2000 || r.body !== r.body.trim())) {
        p.push("body is up to 2000 characters, with no space at either end");
      }
      if (r.shared_at && r.written_at && r.shared_at < r.written_at) p.push("shared_at is before written_at");
      break;
    case "notices":
      if (typeof r.title === "string" && (r.title.length > 120 || r.title !== r.title.trim())) {
        p.push("title is up to 120 characters, with no space at either end");
      }
      if (typeof r.body === "string" && r.body.length > 5000) p.push("body is up to 5000 characters");
      if (r.audience === "classes" && !(Array.isArray(r.classes) && r.classes.length)) p.push("a notice to classes names them");
      if (r.audience === "section" && !r.section) p.push("a notice to a section names it");
      if (r.audience === "child" && !r.child) p.push("a notice to one child names the child");
      if (Array.isArray(r.recipients) && r.recipients.length === 0) p.push("a notice reached at least one person");
      break;
  }
  return p;
}

/**
 * Everything wrong with one record on its own: unknown fields, shapes and
 * rules. References are checked against the package by checkReferences.
 * @param {string} kind
 * @param {unknown} record
 * @returns {string[]}
 */
export function checkRecord(kind, record) {
  const fields = FIELDS[kind];
  if (!fields) return [`unknown kind ${kind}`];
  if (typeof record !== "object" || record === null || Array.isArray(record)) return ["a record is a JSON object"];
  const r = /** @type {Record<string, unknown>} */ (record);
  /** @type {string[]} */
  const problems = [];
  for (const key of Object.keys(r)) {
    if (!(key in fields)) problems.push(`unknown field ${key}`);
  }
  for (const [field, spec] of Object.entries(fields)) problems.push(...checkValue(field, r[field], spec));
  if (problems.length === 0) problems.push(...checkRules(kind, r));
  return problems;
}

/**
 * How a record is named in a problem: its id, or for a kind without ids the
 * fields that name it.
 * @param {string} kind
 * @param {Record<string, any>} r
 */
export function recordKey(kind, r) {
  const by = KEYED_BY[kind];
  if (by) return by.map((f) => String(r?.[f] ?? "?")).join(" ");
  return String(r?.id ?? "?");
}

// ── reading ──────────────────────────────────────────────────────────────────

/**
 * @typedef {{ name: string, slug: string, board?: string | null, udise_code?: string | null, admin_name?: string | null }} PackageSchool
 * @typedef {{ format: string, source: string, school: PackageSchool, files: Record<string, number> }} Manifest
 * @typedef {{ kind: string, line: number, key: string, problem: string }} Problem
 */

/**
 * Read and check package.json.
 * @param {string} dir
 * @returns {Manifest}
 */
export function readManifest(dir) {
  const path = join(dir, "package.json");
  if (!existsSync(path)) throw new PackageRefusal(`no package.json in ${dir}`);
  /** @type {any} */
  let m;
  try {
    m = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new PackageRefusal(`package.json is not JSON: ${/** @type {Error} */ (e).message}`);
  }
  if (m?.format !== FORMAT) throw new PackageRefusal(`package.json format must be ${FORMAT}, not ${JSON.stringify(m?.format)}`);
  if (typeof m.source !== "string" || !SOURCE_RE.test(m.source)) {
    throw new PackageRefusal("package.json source must be lowercase letters, digits and hyphens");
  }
  if (typeof m.school?.name !== "string" || !m.school.name.trim() || typeof m.school?.slug !== "string") {
    throw new PackageRefusal("package.json names the school and its slug");
  }
  if (m.school.admin_name != null && (typeof m.school.admin_name !== "string" || !m.school.admin_name.trim())) {
    throw new PackageRefusal("package.json's admin_name, when given, is the admin's name");
  }
  if (typeof m.files !== "object" || m.files === null) throw new PackageRefusal("package.json lists its files");
  for (const [kind, count] of Object.entries(m.files)) {
    if (!(/** @type {readonly string[]} */ (KINDS).includes(kind))) throw new PackageRefusal(`package.json lists an unknown kind ${kind}`);
    if (!Number.isInteger(count) || /** @type {number} */ (count) < 0) throw new PackageRefusal(`package.json gives ${kind} a count that is not a whole number`);
    if (!existsSync(join(dir, `${kind}.jsonl`))) throw new PackageRefusal(`package.json lists ${kind}, but ${kind}.jsonl is not there`);
  }
  for (const kind of REQUIRED_KINDS) {
    if (!(kind in m.files)) throw new PackageRefusal(`a package holds ${kind}`);
  }
  return /** @type {Manifest} */ (m);
}

/**
 * The records of one kind, one at a time, with their line numbers. A line
 * that is not JSON comes back as `record: undefined` with its problem.
 * @param {string} dir
 * @param {string} kind
 * @returns {AsyncGenerator<{ line: number, record: any, error?: string }>}
 */
export async function* readRecords(dir, kind) {
  const path = join(dir, `${kind}.jsonl`);
  if (!existsSync(path)) return;
  const lines = createInterface({ input: createReadStream(path, "utf8"), crlfDelay: Infinity });
  let line = 0;
  for await (const text of lines) {
    line += 1;
    if (text.trim() === "") continue;
    try {
      yield { line, record: JSON.parse(text) };
    } catch (e) {
      yield { line, record: undefined, error: `not JSON: ${/** @type {Error} */ (e).message}` };
    }
  }
}

const SEP = "\u0001";
export const MAX_PROBLEMS = 1000;

/** A list that keeps its first MAX_PROBLEMS entries and counts the rest in `more`. */
class ProblemList extends Array {
  more = 0;
  /** @param {...Problem} items */
  push(...items) {
    for (const item of items) {
      if (this.length < MAX_PROBLEMS) super.push(item);
      else this.more += 1;
    }
    return this.length;
  }
}

/**
 * A set of keys like "child day", kept as one small set per first part, so
 * three million register lines cost a set of days per child rather than
 * three million strings.
 */
class KeySet {
  constructor() {
    /** @type {Map<string, Set<string>>} */
    this.byFirst = new Map();
  }
  /** @param {string} key */
  split(key) {
    const i = key.indexOf(SEP);
    return i === -1 ? [key, ""] : [key.slice(0, i), key.slice(i + 1)];
  }
  /** @param {string} key */
  has(key) {
    const [a, b] = this.split(key);
    return this.byFirst.get(a)?.has(b) ?? false;
  }
  /** @param {string} key */
  add(key) {
    const [a, b] = this.split(key);
    let set = this.byFirst.get(a);
    if (!set) this.byFirst.set(a, (set = new Set()));
    set.add(b);
  }
}

/**
 * Check a whole package: every record on its own, the counts package.json
 * gives, unique ids, and every reference against the records it names.
 * `more` counts the problems beyond the first MAX_PROBLEMS.
 * Records of the two large kinds are not kept in memory; the others are
 * returned, by kind, for the loader.
 *
 * @param {string} dir
 * @param {{ keep?: boolean }} [options]  keep: return the records (default true)
 * @returns {Promise<{ manifest: Manifest, problems: Problem[], more: number, counts: Record<string, number>, records: Record<string, any[]> }>}
 */
export async function checkPackage(dir, options = {}) {
  const keep = options.keep ?? true;
  const manifest = readManifest(dir);
  // A badly wrong package could list millions of problems: the first
  // MAX_PROBLEMS are kept, and the rest only counted.
  const problems = new ProblemList();
  /** @type {Record<string, number>} */
  const counts = {};
  /** @type {Record<string, Set<string>>} */
  const ids = {};
  /** @type {Record<string, any[]>} */
  const records = {};
  // References to a kind read earlier are checked as they are read; only a
  // kind's references to itself (a calendar day replacing another) wait for
  // the end of the kind. So millions of register lines need no list of their own.
  /** @type {Array<{ kind: string, line: number, key: string, field: string, value: string, target: string[] }>} */
  let later = [];

  for (const kind of KINDS) {
    if (!(kind in manifest.files)) continue;
    const keyed = !!KEYED_BY[kind];
    const seen = keyed ? new KeySet() : new Set();
    const specs = /** @type {Array<[string, ReturnType<typeof parseSpec>]>} */ (
      Object.entries(FIELDS[kind]).map(([f, s]) => [f, parseSpec(s)]).filter(([, s]) => /** @type {any} */ (s).target)
    );
    /** @type {any[]} */
    const kept = [];
    let n = 0;
    for await (const { line, record, error } of readRecords(dir, kind)) {
      n += 1;
      if (error) {
        problems.push({ kind, line, key: "?", problem: error });
        continue;
      }
      const key = recordKey(kind, record);
      for (const problem of checkRecord(kind, record)) problems.push({ kind, line, key, problem });
      const unique = keyed ? KEYED_BY[kind].map((f) => String(record?.[f])).join(SEP) : key;
      if (seen.has(unique)) problems.push({ kind, line, key, problem: keyed ? "appears twice" : "the id appears twice" });
      seen.add(unique);
      for (const [field, s] of specs) {
        const v = record?.[field];
        const values = s.shape === "refs" ? (Array.isArray(v) ? v : []) : v == null ? [] : [v];
        for (const value of values) {
          if (typeof value !== "string") continue;
          const target = /** @type {string[]} */ (s.target);
          if (target.includes(kind)) later.push({ kind, line, key, field, value, target });
          else if (!target.some((t) => ids[t]?.has(value))) {
            problems.push({ kind, line, key, problem: `${field} names ${value}, which is not in ${target.join(" or ")}` });
          }
        }
      }
      if (keep && !keyed) kept.push(record);
    }
    counts[kind] = n;
    if (n !== manifest.files[kind]) {
      problems.push({ kind, line: 0, key: "", problem: `package.json says ${manifest.files[kind]} records, the file holds ${n}` });
    }
    ids[kind] = keyed ? new Set() : /** @type {Set<string>} */ (seen);
    if (keep && !keyed) records[kind] = kept;
    for (const r of later) {
      if (!r.target.some((t) => ids[t]?.has(r.value))) {
        problems.push({ kind: r.kind, line: r.line, key: r.key, problem: `${r.field} names ${r.value}, which is not in ${r.target.join(" or ")}` });
      }
    }
    later = [];
  }

  return { manifest, problems: Array.from(problems), more: problems.more, counts, records };
}
