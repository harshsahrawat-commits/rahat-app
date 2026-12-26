/**
 * Writing a request between people (capability 3; docs/communication.md,
 * decisions 17 to 23): the limits a request and a message keep, the checks
 * they pass before the database is asked, the reasons a decline offers, and
 * the database's refusals in words.
 *
 * WHO A REQUEST MAY GO TO is never typed: the address book in the database,
 * request_people() (migration 20261110150000), answers it for the person
 * signed in, and send_request() checks the choice again. This file only
 * checks what can be checked without the database, so a refusal arrives in
 * words beside its field, and says the database's refusals the same way.
 *
 * Pure: no Supabase, no React. The staff actions (app/actions/requests.ts),
 * the parent routes (app/api/parent/requests) and the tests share it.
 */

import { isValidISODate } from "@/lib/dates";

/** The limits send_request(), reply_to_request() and decline_request() hold. */
export const REQUEST_LIMITS = { title: 120, body: 2000, declineWords: 500 } as const;

/** A question, or something to do (only staff ask for something to do). */
export const REQUEST_KINDS = ["question", "task"] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];

/**
 * Who a request goes to: a member of staff, the office, a child's family, or
 * another department (Finance, Medical; migration 20261121180000), which
 * only a member of staff writes to.
 */
export const REQUEST_TO_KINDS = ["staff", "office", "family", "department"] as const;
export type RequestToKind = (typeof REQUEST_TO_KINDS)[number];

/**
 * Rahat's own named jobs a request to a department may name, whose holder
 * gets it first (send_request()'s p_to_job; the same list the database
 * accepts, migration 20261121180000). Only these route work: a job the
 * school names in its own words is a label (docs/departments.md, "Readings taken").
 */
export const REQUEST_TO_JOBS = ["payslips"] as const;
export type RequestToJob = (typeof REQUEST_TO_JOBS)[number];

/** The short reasons a decline offers, and "Other" with the person's own words. */
export const DECLINE_REASONS = ["not_mine", "ask_office", "later_this_week", "cant_today", "other"] as const;
export type DeclineReason = (typeof DECLINE_REASONS)[number];

export const DECLINE_WORDS: Record<DeclineReason, string> = {
  not_mine: "Not mine to answer",
  ask_office: "Ask the office",
  later_this_week: "Later this week",
  cant_today: "Can't do it today",
  other: "Other",
};

export function isRequestKind(value: unknown): value is RequestKind {
  return typeof value === "string" && (REQUEST_KINDS as readonly string[]).includes(value);
}

export function isRequestToKind(value: unknown): value is RequestToKind {
  return typeof value === "string" && (REQUEST_TO_KINDS as readonly string[]).includes(value);
}

export function isRequestToJob(value: unknown): value is RequestToJob {
  return typeof value === "string" && (REQUEST_TO_JOBS as readonly string[]).includes(value);
}

export function isDeclineReason(value: unknown): value is DeclineReason {
  return typeof value === "string" && (DECLINE_REASONS as readonly string[]).includes(value);
}

/** A button reply's code, as reply_to_request() takes it: "yes", "not_today". */
const CHOICE_RE = /^[a-z][a-z_]{0,39}$/;

export function isChoice(value: unknown): value is string {
  return typeof value === "string" && CHOICE_RE.test(value);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isId(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** The words the requests' actions and routes say. */
export const REQUEST_WORDS = {
  /** A conversation the person may not read, or one that does not exist: the same words. */
  notYours: "That conversation isn't yours.",
  errors: {
    title: "Give it a short title, up to 120 characters.",
    body: "Write your message first.",
    bodyLong: "A message can be up to 2,000 characters.",
    kind: "Choose whether it's a question or something to do.",
    to: "Choose who it goes to.",
    neededBy: "Needed by can't be before today.",
    about: "Choose which child it's about.",
    declineReason: "Choose a reason.",
    declineWords: "Say why, in up to 500 characters.",
    signIn: "Sign in again.",
    notStaff: "Only the school's staff can do that here.",
    notParent: "You can write only about your own child.",
    tryAgain: "Couldn't do that right now. Try again in a moment.",
  },
} as const;

/** The database's refusals (hints of migration 20261110150000), in words. */
export const REQUEST_REFUSALS: Record<string, string> = {
  request_not_staff: REQUEST_WORDS.errors.notStaff,
  request_not_parent: REQUEST_WORDS.errors.notParent,
  request_side: REQUEST_WORDS.errors.tryAgain,
  request_key_taken: REQUEST_WORDS.errors.tryAgain,
  request_kind: REQUEST_WORDS.errors.kind,
  request_title: REQUEST_WORDS.errors.title,
  request_body: REQUEST_WORDS.errors.bodyLong,
  request_needed_by: REQUEST_WORDS.errors.neededBy,
  request_about: REQUEST_WORDS.errors.notParent,
  request_out_of_reach: "That's not someone you can write to about this.",
  request_closes_by: REQUEST_WORDS.errors.tryAgain,
  request_to: REQUEST_WORDS.errors.to,
  request_to_self: "Choose someone other than yourself.",
  request_nobody: "Nobody is there to answer it today. Try the office.",
  request_not_yours: REQUEST_WORDS.notYours,
  request_closed: "This conversation has closed.",
  request_choice: REQUEST_WORDS.errors.tryAgain,
  request_not_task: "Only something to do can be taken on.",
  request_accepted: "Someone has already said they'll do it.",
  request_handled: "A colleague is handling this, so it's theirs to say they'll do it.",
  request_decline_reason: REQUEST_WORDS.errors.declineWords,
  request_not_office: "That conversation isn't the office's.",
  request_not_department: "That conversation isn't one of your departments'.",
  request_not_head: "Only the department's head, or the admin, can hand it to someone.",
  request_hand_to: "Choose someone else who is in the department today. It can't go to whoever asked it.",
};

/** The form's fields, for a refusal to sit beside. */
export type RequestField = "title" | "body" | "kind" | "to" | "neededBy" | "about";

const FIELD_OF: Partial<Record<string, RequestField>> = {
  request_title: "title",
  request_body: "body",
  request_kind: "kind",
  request_to: "to",
  request_to_self: "to",
  request_out_of_reach: "to",
  request_nobody: "to",
  request_needed_by: "neededBy",
};

/** A refusal from the database, in words and with its field; null for one the caller must log. */
export function refusalFor(hint: string | null | undefined): { error: string; field?: RequestField } | null {
  if (!hint) return null;
  const error = REQUEST_REFUSALS[hint];
  if (!error) return null;
  const field = FIELD_OF[hint];
  return field ? { error, field } : { error };
}

/** What a person writes to send a request. */
export type RequestInput = {
  kind: unknown;
  toKind: unknown;
  toStaffId: unknown;
  /** The department it goes to, for toKind "department". */
  toDepartmentId?: unknown;
  /** Rahat's named job ("payslips"; send_request()'s p_to_job): in a department its holder gets it first; to one person it marks a salary question. */
  toJob?: unknown;
  title: unknown;
  body: unknown;
  aboutStudentId?: unknown;
  aboutSectionId?: unknown;
  aboutOn?: unknown;
  neededBy?: unknown;
  /** "register": something to do that closes once that Section's register for that day is taken (a cover request, R8). */
  closesBy?: unknown;
};

/** The request as send_request() takes it, once checked. */
export type CheckedRequest = {
  kind: RequestKind;
  toKind: RequestToKind;
  toStaffId: string | null;
  toDepartmentId: string | null;
  toJob: RequestToJob | null;
  title: string;
  body: string;
  aboutStudentId: string | null;
  aboutSectionId: string | null;
  aboutOn: string | null;
  neededBy: string | null;
  closesBy: "register" | null;
};

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const optionalId = (value: unknown) => (isId(value) ? value : null);
const optionalDate = (value: unknown) => (typeof value === "string" && isValidISODate(value) ? value : null);

/** A message's words, trimmed, or the refusal for its length. */
export function checkBody(value: unknown): { ok: true; body: string } | { ok: false; error: string; field: "body" } {
  const body = text(value);
  if (!body) return { ok: false, error: REQUEST_WORDS.errors.body, field: "body" };
  if (body.length > REQUEST_LIMITS.body) return { ok: false, error: REQUEST_WORDS.errors.bodyLong, field: "body" };
  return { ok: true, body };
}

/**
 * Checks a request before the database is asked. `side` is who asks: a
 * parent writes only questions, and only about their own child, which is
 * named; a family is written to only about the child. `today` is today in
 * India.
 */
export function checkRequest(
  input: RequestInput,
  side: "staff" | "parent",
  today: string,
): { ok: true; request: CheckedRequest } | { ok: false; error: string; field?: RequestField } {
  const kind = isRequestKind(input.kind) ? input.kind : null;
  if (!kind || (kind === "task" && side === "parent")) return { ok: false, error: REQUEST_WORDS.errors.kind, field: "kind" };
  const toKind = isRequestToKind(input.toKind) ? input.toKind : null;
  const toStaffId = optionalId(input.toStaffId);
  // A department is named by its id, and only a member of staff writes to one (parents write to the office).
  const toDepartmentId = optionalId(input.toDepartmentId);
  // Only Rahat's own named jobs route work: inside a department (send_request(), migration 20261121180000), or as a
  // salary question to one person, "Not received" while Finance is off (20261222220000; audit F-129). Only a member
  // of staff names one: a family naming the Payslips job would learn who looks after salaries.
  const toJob = isRequestToJob(input.toJob) ? input.toJob : null;
  if (
    !toKind ||
    (toKind === "staff") !== (toStaffId !== null) ||
    (toKind === "department") !== (toDepartmentId !== null) ||
    ((toKind === "family" || toKind === "department") && side === "parent") ||
    (input.toJob !== undefined && input.toJob !== null && (!toJob || side !== "staff" || (toKind !== "department" && toKind !== "staff")))
  ) {
    return { ok: false, error: REQUEST_WORDS.errors.to, field: "to" };
  }
  const title = text(input.title).replace(/\s+/g, " ");
  if (!title || title.length > REQUEST_LIMITS.title) return { ok: false, error: REQUEST_WORDS.errors.title, field: "title" };
  const body = checkBody(input.body);
  if (!body.ok) return body;
  const aboutStudentId = optionalId(input.aboutStudentId);
  const aboutSectionId = optionalId(input.aboutSectionId);
  if (side === "parent" && (!aboutStudentId || aboutSectionId)) return { ok: false, error: REQUEST_WORDS.errors.about, field: "about" };
  if (toKind === "family" && !aboutStudentId) return { ok: false, error: REQUEST_WORDS.errors.about, field: "about" };
  const neededBy = optionalDate(input.neededBy);
  if (input.neededBy !== undefined && input.neededBy !== null && input.neededBy !== "" && !neededBy) {
    return { ok: false, error: REQUEST_WORDS.errors.neededBy, field: "neededBy" };
  }
  if (neededBy && neededBy < today) return { ok: false, error: REQUEST_WORDS.errors.neededBy, field: "neededBy" };
  const aboutOn = optionalDate(input.aboutOn);
  // A cover request: something to do, for a colleague, about one Section's
  // register on one day, as send_request() holds it (request_closes_by).
  const closesBy = input.closesBy === "register" ? "register" : null;
  if (input.closesBy !== undefined && input.closesBy !== null && !closesBy) return { ok: false, error: REQUEST_WORDS.errors.tryAgain };
  if (closesBy && (kind !== "task" || toKind !== "staff" || !aboutSectionId || !aboutOn)) return { ok: false, error: REQUEST_WORDS.errors.tryAgain };
  return {
    ok: true,
    request: {
      kind,
      toKind,
      toStaffId,
      toDepartmentId,
      toJob,
      title,
      body: body.body,
      aboutStudentId,
      aboutSectionId,
      aboutOn,
      neededBy,
      closesBy,
    },
  };
}

/** A checked request as send_request()'s arguments, with the side and the form's key. */
export function sendArgs(schoolId: string, requestKey: string, side: "staff" | "parent", r: CheckedRequest) {
  return {
    p_school_id: schoolId,
    p_request_key: requestKey,
    p_side: side,
    p_to_kind: r.toKind,
    p_to_staff_id: r.toStaffId,
    p_kind: r.kind,
    p_title: r.title,
    p_body: r.body,
    ...(r.aboutStudentId ? { p_about_student_id: r.aboutStudentId } : {}),
    ...(r.aboutSectionId ? { p_about_section_id: r.aboutSectionId } : {}),
    ...(r.aboutOn ? { p_about_on: r.aboutOn } : {}),
    ...(r.neededBy ? { p_needed_by: r.neededBy } : {}),
    ...(r.closesBy ? { p_closes_by: r.closesBy } : {}),
    ...(r.toDepartmentId ? { p_to_department_id: r.toDepartmentId } : {}),
    ...(r.toJob ? { p_to_job: r.toJob } : {}),
  };
}

/** A decline's reason and words, checked: "Other" needs words, up to 500 characters. */
export function checkDecline(
  reason: unknown,
  words: unknown,
): { ok: true; reason: DeclineReason; words: string | null } | { ok: false; error: string } {
  if (!isDeclineReason(reason)) return { ok: false, error: REQUEST_WORDS.errors.declineReason };
  const said = text(words);
  if (said.length > REQUEST_LIMITS.declineWords || (reason === "other" && !said)) return { ok: false, error: REQUEST_WORDS.errors.declineWords };
  return { ok: true, reason, words: said || null };
}
